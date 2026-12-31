"""One scanner only. Never reserve capacity or replace an existing host."""
import base64
import hmac
import http.client
import ipaddress
import json
import os
from pathlib import Path
import ssl
import sys
import time

import oci
from oci.core import models as m

env = os.environ
shape = "VM.Standard.A1.Flex"
name = "clearpath-clamav"
region = "us-ashburn-1"
scripts = Path(__file__).parent


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def derive(label):
    return hmac.new(env["ACTIVATION"].encode(), label.encode(), "sha256").hexdigest()


def application(body=None):
    conn = http.client.HTTPSConnection("promptarmor-take-home.vercel.app", timeout=65)
    headers = {"Authorization": "Bearer " + derive("register"), "Content-Type": "application/json"}
    if body is None:
        headers["X-Preflight"] = "1"
    conn.request("POST", "/api/scanner", json.dumps(body), headers)
    response = conn.getresponse()
    require(response.status == 200, f"Registration API HTTP {response.status}")
    return json.loads(response.read(10240))


def bootstrap():
    adapter = base64.b64encode((scripts / "scanner.mjs").read_bytes()).decode()
    data = (scripts / "scanner-host.sh").read_text().replace("__SCANNER__", adapter)
    data = data.replace("__TOKEN__", derive("scanner")).encode()
    require(len(data) < 30000, "Cloud init payload too large")
    return base64.b64encode(data).decode()


def check_limits(limits, tenancy):
    # Oracle reports trial/paid limits too. Apply the smaller free envelope explicitly.
    for service, key, ceiling, needed in [
        ("compute", "standard-a1-core-regional-count", 2, 1),
        ("compute", "standard-a1-memory-regional-count", 12, 6),
        ("block-storage", "total-free-storage-gb-regional", 200, 50),
    ]:
        data = limits.get_resource_availability(service, key, tenancy).data
        require(data.used is not None and 0 <= data.used <= ceiling - needed
                and data.available is not None and data.available >= needed,
                "Insufficient confirmed free allowance: " + key)
    print("Regional free allowance checks passed")


def report(client, tenancy, domains):
    shapes = [m.CreateCapacityReportShapeAvailabilityDetails(
        instance_shape=shape, instance_shape_config=m.CapacityReportInstanceShapeConfig(
            ocpus=1, memory_in_gbs=gb)) for gb in (6, 4)]
    choices = []
    for ad in domains:
        details = m.CreateComputeCapacityReportDetails(
            compartment_id=tenancy, availability_domain=ad, shape_availabilities=shapes)
        rows = client.create_compute_capacity_report(details).data.shape_availabilities
        require(len(rows) == 2, "Incomplete report")
        for row in rows:
            gb = row.instance_shape_config.memory_in_gbs
            status = row.availability_status
            require(gb in (4, 6) and status in ("AVAILABLE", "OUT_OF_HOST_CAPACITY",
                    "HARDWARE_NOT_SUPPORTED"), "Unexpected capacity response")
            print(f"AD-{ad[-1]} / {gb} GB / {status}")
            if status == "AVAILABLE":
                choices.append((gb, ad))
    return sorted(choices, reverse=True)


def verify(ip):
    require(ipaddress.IPv4Address(ip).is_global, "Expected public IPv4")
    # No credentials travel on this discovery connection. Authenticate the
    # certificate by its HMAC before the app sends any authenticated scan.
    conn = http.client.HTTPSConnection(ip, context=ssl._create_unverified_context(), timeout=10)
    conn.request("GET", "/identity")
    res = conn.getresponse()
    if res.status != 200:
        raise ConnectionError("Booting")
    identity = json.loads(res.read(8192))
    expected = hmac.new(derive("scanner").encode(), identity["certificate"].encode(), "sha256")
    require(hmac.compare_digest(expected.hexdigest(), identity["proof"]), "Invalid certificate proof")
    body = dict(ip=ip, certificate=identity["certificate"], proof=identity["proof"])
    require(application(body).get("verified") is True, "Application verification failed")
    print("Live scanner verified with clean and antivirus test payloads")
    with open(env["GITHUB_OUTPUT"], "a") as f:
        print("verified=true", file=f)


def main():
    config = dict(region=region, tenancy=env["TENANCY"], user=env["USER_ID"],
                  fingerprint=env["FINGERPRINT"], key_content=env["KEY"])
    c, subnet = env["COMPARTMENT"], env["SUBNET"]
    domains = [f"{env['AD_PREFIX']}:US-ASHBURN-AD-{i}" for i in (1, 2, 3)]
    compute = oci.core.ComputeClient(config)
    network = oci.core.VirtualNetworkClient(config)
    block = oci.core.BlockstorageClient(config)
    limits = oci.limits.LimitsClient(config)
    page = oci.pagination.list_call_get_all_results
    stage = "checking activation"
    try:
        active = application()["active"]
        stage = "checking compartment"
        require(c != config["tenancy"] and network.get_subnet(subnet).data.compartment_id == c,
                "Unexpected compartment")
        hosts = page(compute.list_instances, c).data
        if not hosts:
            require(active is False, "Registered scanner missing")
            stage = "checking network and boot volumes"
            require(not page(compute.list_vnic_attachments, c).data, "Existing network attachment")
            for ad in domains:
                require(not page(block.list_boot_volumes, availability_domain=ad, compartment_id=c).data, "Existing boot volume")
            stage = "checking limits"
            check_limits(limits, config["tenancy"])
            for resource, cap in (("core", 1), ("memory", 6)):
                value = limits.get_resource_availability(
                    "compute", f"standard-a1-{resource}-regional-count", c).data
                require(value.effective_quota_value == cap and value.available == cap,
                        "Unexpected compartment quota")
            stage = "selecting Ubuntu ARM image"
            images = page(compute.list_images, c, operating_system="Canonical Ubuntu",
                          operating_system_version="24.04", shape=shape,
                          lifecycle_state="AVAILABLE").data
            image = max((i for i in images if i.display_name.startswith("Canonical-Ubuntu-24.04-aarch64-")
                         and i.compartment_id is None), key=lambda i: i.time_created, default=None)
            require(image is not None, "No official Ubuntu ARM platform image")
            stage = "checking capacity"
            choices = report(compute, config["tenancy"], domains)
            gb, ad = choices[0] if choices else (6, domains[0])
            launch = m.LaunchInstanceDetails(
                compartment_id=c, availability_domain=ad, display_name=name, shape=shape,
                shape_config=m.LaunchInstanceShapeConfigDetails(ocpus=1, memory_in_gbs=gb),
                source_details=m.InstanceSourceViaImageDetails(
                    image_id=image.id, boot_volume_size_in_gbs=50, boot_volume_vpus_per_gb=10),
                instance_options=m.InstanceOptions(are_legacy_imds_endpoints_disabled=True),
                create_vnic_details=m.CreateVnicDetails(subnet_id=subnet, assign_public_ip=True),
                metadata={"user_data": bootstrap()})
            if not choices or env.get("LAUNCH") != "enabled":
                print("Preflight passed. No instance requested.")
                return
            if env.get("GITHUB_OUTPUT"):
                with open(env["GITHUB_OUTPUT"], "a") as out:
                    print("provisioning=true", file=out)
            stage = "launching one scanner"
            check_limits(limits, config["tenancy"])
            require(not page(compute.list_instances, c).data, "Concurrent launch")
            try:
                host = compute.launch_instance(launch, opc_retry_token="clearpath-" + ad[-1] + "-" + str(int(gb)),
                    retry_strategy=oci.retry.NoneRetryStrategy()).data
            except oci.exceptions.ServiceError as exc:
                if "out of host capacity" in exc.message.lower():
                    print("Capacity taken. Retry next scheduled run.")
                    return
                raise
        else:
            if env.get("GITHUB_OUTPUT"):
                with open(env["GITHUB_OUTPUT"], "a") as out:
                    print("provisioning=true", file=out)
            require(len(hosts) == 1, "Unexpected instance count")
            host = hosts[0]
        require(host.display_name == name and host.shape == shape and host.shape_config.ocpus == 1
                and host.shape_config.memory_in_gbs in (4, 6), "Unexpected scanner host")
        stage = "verifying scanner"
        for _ in range(35):
            attachments = compute.list_vnic_attachments(c, instance_id=host.id).data
            if len(attachments) == 1 and attachments[0].lifecycle_state == "ATTACHED":
                nic = network.get_vnic(attachments[0].vnic_id).data
                require(nic.subnet_id == subnet, "Unexpected network")
                if nic.public_ip:
                    try:
                        verify(nic.public_ip)
                        return
                    except (OSError, http.client.HTTPException):
                        pass
            time.sleep(20)
        raise ValueError("Scanner still unavailable. Existing host retained.")
    except Exception as exc:
        detail = str(exc) if type(exc) is ValueError else getattr(exc, "code", type(exc).__name__)
        print(f"::error::{stage}: {detail}")
        sys.exit(1)


if __name__ == "__main__":
    main()
