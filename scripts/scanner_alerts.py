"""Report scanner and production transitions using only the repository's built-in token."""
import json
import os
import subprocess

DEMO = "Live demo availability needs attention"
SUCCESS = "ClamAV deployment verified"
CHECK = "ClamAV capacity check needs attention"
DEPLOY = "ClamAV deployment or verification needs attention"


def changes(issues, result, verified, provisioning, demo=False):
    # Only touch issues created by this automation, never lookalike user reports.
    ours = [i for i in issues if i["user"]["login"] == "github-actions[bot]"
            and not i.get("pull_request") and (i.get("body") or "").startswith("<!-- scanner-alert-v1 -->")]
    opened = {i["title"]: i["number"] for i in ours if i["state"] == "open"}
    if demo:
        if result == "failure" and DEMO not in opened:
            yield "create", DEMO
        elif result == "success" and DEMO in opened:
            yield "close", opened[DEMO]
        return
    if result == "failure":
        title = DEPLOY if provisioning or verified else CHECK
        if title not in opened:
            yield "create", title
    elif result == "success":
        if verified and not any(i["title"] == SUCCESS for i in ours):
            yield "create", SUCCESS
        for title in ([CHECK, DEPLOY] if verified else [CHECK]):
            if title in opened:
                yield "close", opened[title]


def api(path, payload=None, method="POST"):
    args = ["gh", "api", path]
    if payload is None:
        args += ["--paginate", "--slurp"]
    else:
        args += ["--method", method, "--input", "-"]
    return json.loads(subprocess.check_output(
        args, input=json.dumps(payload).encode() if payload else None))


def main():
    env = os.environ
    repo = env["GITHUB_REPOSITORY"]
    owner = repo.split("/")[0]
    path = f"repos/{repo}/issues"
    url = f"https://github.com/{repo}/actions/runs/{env['GITHUB_RUN_ID']}/attempts/{env['GITHUB_RUN_ATTEMPT']}"
    pages = api(path + "?state=all&per_page=100")
    issues = [issue for page in pages for issue in page]
    for action, value in changes(issues, env["CHECK_RESULT"], env.get("VERIFIED") == "true",
                                 env.get("PROVISIONING") == "true", env.get("MONITOR_DEMO") == "true"):
        if action == "create":
            issue = api(path, {"title": value, "assignees": [owner],
                               "body": f"<!-- scanner-alert-v1 -->\n{value}. [View workflow run]({url})"})
            if owner not in [a["login"] for a in issue["assignees"]]:
                raise RuntimeError("GitHub did not assign the notification")
        else:
            api(f"{path}/{value}", {"state": "closed", "state_reason": "completed"}, "PATCH")
        print(action, value)


if __name__ == "__main__":
    main()
