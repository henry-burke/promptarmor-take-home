"""Report transient A1 capacity only. No reservation or instance launch."""
import os
import sys

import oci
from oci.core import models

env = os.environ
config = dict(region="us-ashburn-1", tenancy=env["TENANCY"], user=env["USER_ID"],
              fingerprint=env["FINGERPRINT"], key_content=env["KEY"])
client = oci.core.ComputeClient(config, timeout=(5, 25))
shapes = [
    models.CreateCapacityReportShapeAvailabilityDetails(
        instance_shape="VM.Standard.A1.Flex",
        instance_shape_config=models.CapacityReportInstanceShapeConfig(
            ocpus=1, memory_in_gbs=gb))
    for gb in (6, 4)
]
available = False
failed = False
with open(env["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
    for domain in (1, 2, 3):
        try:
            report = client.create_compute_capacity_report(
                models.CreateComputeCapacityReportDetails(
                    compartment_id=config["tenancy"],
                    availability_domain=f"{env['AD_PREFIX']}:US-ASHBURN-AD-{domain}",
                    shape_availabilities=shapes))
            results = report.data.shape_availabilities
            if len(results) != len(shapes):
                raise ValueError("Incomplete capacity report")
            for result in results:
                status = result.availability_status
                gb = result.instance_shape_config.memory_in_gbs
                line = f"AD-{domain}, 1 OCPU, {gb} GB — {status}"
                print(line)
                print("-", line, file=summary)
                available |= status == "AVAILABLE"
                failed |= status not in {"AVAILABLE", "OUT_OF_HOST_CAPACITY",
                                         "HARDWARE_NOT_SUPPORTED"}
        except Exception as exc:
            # Never log request bodies, signed headers or tenancy identifiers.
            print(f"::error::AD-{domain} check failed ({type(exc).__name__}, "
                  f"{getattr(exc, 'code', 'see SDK configuration')})")
            failed = True
    if available:
        message = "Ashburn A1 capacity reported. Verify free quota before launch."
        print("::notice::" + message)
        print("\n**" + message + "**", file=summary)
sys.exit(int(failed))
