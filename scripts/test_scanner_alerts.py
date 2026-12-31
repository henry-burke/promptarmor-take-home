import unittest
from scanner_alerts import DEMO, CHECK, DEPLOY, SUCCESS, changes


def issue(title, state="open"):
    return {"number": 7, "title": title, "user": {"login": "github-actions[bot]"},
            "state": state, "body": "<!-- scanner-alert-v1 -->"}


class Alerts(unittest.TestCase):
    def test_demo_monitor(self):
        self.assertEqual(list(changes([], "failure", False, False, True)), [("create", DEMO)])
        self.assertEqual(list(changes([issue(DEMO)], "failure", False, False, True)), [])
        self.assertEqual(list(changes([issue(DEMO)], "success", False, False, True)), [("close", 7)])
        self.assertEqual(list(changes([issue(DEPLOY)], "success", False, False, True)), [])
        self.assertEqual(list(changes([issue(DEMO)], "success", False, False)), [])

    def test_waiting(self):
        self.assertEqual(list(changes([], "success", False, False)), [])
        self.assertEqual(list(changes([issue(DEPLOY)], "success", False, False)), [])

    def test_deployment(self):
        self.assertEqual(list(changes([issue(DEPLOY)], "success", True, True)),
                         [("create", SUCCESS), ("close", 7)])
        self.assertEqual(list(changes([issue(SUCCESS, "closed")], "success", True, True)), [])

    def test_demo_failure_after_scan(self):
        self.assertEqual(list(changes([], "failure", True, True)), [("create", DEPLOY)])
        self.assertEqual(list(changes([issue(DEPLOY)], "failure", True, True)), [])

    def test_check_recovery_and_recurrence(self):
        self.assertEqual(list(changes([issue(CHECK)], "success", False, False)), [("close", 7)])
        self.assertEqual(list(changes([issue(CHECK, "closed")], "failure", False, False)),
                         [("create", CHECK)])

    def test_ignore_lookalikes(self):
        other = issue(CHECK)
        other["user"]["login"] = "someone"
        self.assertEqual(list(changes([other], "success", True, True)), [("create", SUCCESS)])


if __name__ == "__main__":
    unittest.main()
