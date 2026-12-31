import base64
import runpy
import subprocess
import unittest
from pathlib import Path
from types import SimpleNamespace as Obj
from unittest.mock import MagicMock, patch

import oci

main = runpy.run_path(str(Path(__file__).with_name("oracle-capacity.py")))["main"]


class ProvisionTest(unittest.TestCase):
    def setUp(self):
        self.api = MagicMock()
        self.api.get_subnet.return_value.data.compartment_id = "box"
        self.api.list_instances.return_value.data = []
        self.api.list_boot_volumes.return_value.data = []
        self.api.get_resource_availability.return_value.data = Obj(used=0, available=200)
        self.api.list_images.return_value.data = [Obj(display_name="Canonical-Ubuntu-24.04-aarch64-test",
                                                 compartment_id=None, id="image", time_created=1)]
        self.api.create_compute_capacity_report.return_value.data.shape_availabilities = [
            Obj(instance_shape_config=Obj(memory_in_gbs=gb), availability_status="AVAILABLE")
            for gb in (6, 4)]
        self.host = Obj(id="host", display_name="clearpath-clamav", shape="VM.Standard.A1.Flex",
                        shape_config=Obj(ocpus=1, memory_in_gbs=6))
        self.api.launch_instance.return_value.data = self.host
        self.api.list_vnic_attachments.side_effect = lambda c, **kw: Obj(
            data=[Obj(lifecycle_state="ATTACHED", vnic_id="nic")] if kw else [])
        def limits(service, key, compartment):
            if compartment == "root":
                return self.api.get_resource_availability.return_value
            cap = 1 if "core" in key else 6
            return Obj(data=Obj(available=cap,effective_quota_value=cap))
        self.api.get_resource_availability.side_effect = limits
        self.api.get_vnic.return_value.data = Obj(subnet_id="net", public_ip="example")
        self.env = dict(TENANCY="root", USER_ID="", FINGERPRINT="", KEY="", ACTIVATION="a"*64,
                        COMPARTMENT="box", SUBNET="net", AD_PREFIX="test", LAUNCH="enabled")
        self.verify = MagicMock()

    def run_check(self):
        with patch.dict(main.__globals__, env=self.env, application=lambda: {"active": False},
                        verify=self.verify), patch.multiple(oci.core, ComputeClient=lambda c:self.api,
                        VirtualNetworkClient=lambda c:self.api, BlockstorageClient=lambda c:self.api), \
                patch.object(oci.limits, "LimitsClient", lambda c:self.api), \
                patch.object(oci.pagination, "list_call_get_all_results", lambda f,*a,**kw:f(*a,**kw)):
            main()

    def test_launch(self):
        self.run_check()
        self.api.launch_instance.assert_called_once()
        host = self.api.launch_instance.call_args.args[0]
        self.assertEqual((host.shape, host.shape_config.ocpus, host.shape_config.memory_in_gbs,
                          host.source_details.boot_volume_size_in_gbs), ("VM.Standard.A1.Flex",1,6,50))
        data = base64.b64decode(host.metadata["user_data"])
        self.assertNotIn(b"__TOKEN__", data)
        self.assertNotIn(b"a"*64, data)
        subprocess.run(["bash","-n"], input=data, check=True)
        subprocess.run(["bash","-n"], input=data.split(b"<<'INSTALL'\n")[1].split(b"\nINSTALL\n")[0], check=True)
        self.verify.assert_called_once()

    def test_resume(self):
        self.api.list_instances.return_value.data = [self.host]
        self.run_check()
        self.api.launch_instance.assert_not_called()
        self.verify.assert_called_once()

    def test_quota(self):
        self.api.get_resource_availability.return_value.data.used = 2
        with patch("builtins.print"), self.assertRaises(SystemExit):
            self.run_check()
        self.api.launch_instance.assert_not_called()

    def test_no_capacity(self):
        for row in self.api.create_compute_capacity_report.return_value.data.shape_availabilities:
            row.availability_status = "OUT_OF_HOST_CAPACITY"
        self.run_check()
        self.api.launch_instance.assert_not_called()

    def test_orphan_disk(self):
        self.api.list_boot_volumes.return_value.data = ["disk"]
        with patch("builtins.print"), self.assertRaises(SystemExit):
            self.run_check()
        self.api.launch_instance.assert_not_called()

    def test_disabled(self):
        self.env["LAUNCH"] = ""
        self.run_check()
        self.api.launch_instance.assert_not_called()


if __name__ == "__main__":
    unittest.main()
