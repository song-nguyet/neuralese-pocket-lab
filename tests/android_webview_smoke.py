#!/usr/bin/env python3
"""Real Android emulator + WebView smoke for Neuralese Pocket Lab.

The workflow installs the signed release APK, launches MainActivity with the
opt-in `webview_debug` boolean extra, forwards the WebView DevTools socket over
adb, and drives the real WebView through the Chrome DevTools Protocol.

This checks what static archive inspection cannot:
  * the release APK launches and its WebView loads bundled appassets pages;
  * the AndroidPocketBridge JavaScript interface works;
  * all seven Academy lessons mount, progress completes, export/import works;
  * the C01-C56 Claim Explorer renders 56 ledger cards and filters by search;
  * the lab iframe loads the bundled observatory root page.
"""
from __future__ import annotations

import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

import websocket

PACKAGE = "vn.songnguyet.neuralesepocketlab"
ACTIVITY = f"{PACKAGE}/.MainActivity"


def adb(*args: str, check: bool = True, timeout: int = 60) -> str:
    command = ["adb", *args]
    result = subprocess.run(
        command,
        text=True,
        capture_output=True,
        timeout=timeout,
        check=False,
    )
    if check and result.returncode != 0:
        raise RuntimeError(
            f"adb {' '.join(args)} failed ({result.returncode}): {result.stderr.strip()}"
        )
    return result.stdout


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_boot(timeout: int = 120) -> None:
    adb("wait-for-device", timeout=timeout)
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        value = adb("shell", "getprop", "sys.boot_completed", check=False).strip()
        if value == "1":
            return
        time.sleep(1)
    raise TimeoutError("Android emulator did not finish booting")


def resumed_activity() -> str:
    output = adb("shell", "dumpsys", "activity", "activities", check=False)
    lines = [
        line.strip()
        for line in output.splitlines()
        if "ResumedActivity" in line or "resumedActivity" in line
    ]
    return lines[0] if lines else ""


def wait_resumed(predicate, description: str, timeout: int = 20) -> str:
    deadline = time.monotonic() + timeout
    last = ""
    while time.monotonic() < deadline:
        last = resumed_activity()
        if last and predicate(last):
            return last
        time.sleep(0.25)
    raise AssertionError(f"Timed out waiting for resumed activity: {description}; last={last!r}")


def launch_app() -> None:
    adb("shell", "am", "force-stop", PACKAGE)
    # Explicit opt-in extra: normal release launches keep WebView debugging off.
    adb(
        "shell",
        "am",
        "start",
        "-W",
        "-n",
        ACTIVITY,
        "--ez",
        "webview_debug",
        "true",
        timeout=120,
    )


def devtools_candidates() -> list[str]:
    candidates: list[str] = []
    pid = adb("shell", "pidof", PACKAGE, check=False).strip().split()
    for item in pid:
        candidates.append(f"webview_devtools_remote_{item}")
    unix = adb("shell", "cat", "/proc/net/unix", check=False)
    for line in unix.splitlines():
        if "webview_devtools_remote" not in line:
            continue
        name = line.split()[-1].lstrip("@")
        if name and name not in candidates:
            candidates.append(name)
    return candidates


class DevToolsEndpoint:
    def __init__(self) -> None:
        self.forwarded: dict[str, int] = {}

    def target_for(self, timeout: int = 45) -> dict:
        deadline = time.monotonic() + timeout
        last_error = "no WebView DevTools socket yet"
        while time.monotonic() < deadline:
            for name in devtools_candidates():
                if name not in self.forwarded:
                    port = free_port()
                    adb("forward", f"tcp:{port}", f"localabstract:{name}")
                    self.forwarded[name] = port
                port = self.forwarded[name]
                try:
                    with urllib.request.urlopen(
                        f"http://127.0.0.1:{port}/json/list", timeout=2
                    ) as response:
                        targets = json.loads(response.read().decode("utf-8"))
                    pages = [
                        item
                        for item in targets
                        if item.get("type") == "page" and item.get("webSocketDebuggerUrl")
                    ]
                    if pages:
                        pages.sort(
                            key=lambda item: not str(item.get("url", "")).startswith(
                                "https://appassets.androidplatform.net/assets/"
                            )
                        )
                        target = pages[0]
                        target["_localPort"] = port
                        return target
                    last_error = f"{name}: no page target yet ({len(targets)} targets)"
                except Exception as error:  # noqa: BLE001 - diagnostic retained below
                    last_error = f"{name}: {error}"
            time.sleep(0.5)
        raise TimeoutError(f"WebView DevTools endpoint unavailable: {last_error}")

    def close(self) -> None:
        for port in self.forwarded.values():
            adb("forward", "--remove", f"tcp:{port}", check=False)


class CDP:
    def __init__(self, websocket_url: str) -> None:
        self.ws = websocket.create_connection(websocket_url, timeout=10, suppress_origin=True)
        self.next_id = 0
        self.events: list[dict] = []

    def close(self) -> None:
        try:
            self.ws.close()
        except Exception:  # noqa: BLE001
            pass

    def call(self, method: str, params: dict | None = None, timeout: float = 25) -> dict:
        self.next_id += 1
        request_id = self.next_id
        self.ws.send(json.dumps({"id": request_id, "method": method, "params": params or {}}))
        deadline = time.monotonic() + timeout
        self.ws.settimeout(0.5)
        while time.monotonic() < deadline:
            try:
                raw = self.ws.recv()
            except websocket.WebSocketTimeoutException:
                continue
            if not raw:
                continue
            message = json.loads(raw)
            if message.get("id") == request_id:
                if "error" in message:
                    raise RuntimeError(f"{method} failed: {message['error']}")
                return message.get("result", {})
            self.events.append(message)
        raise TimeoutError(f"CDP command timed out: {method}")

    def evaluate(self, expression: str, context_id: int | None = None) -> object:
        params = {
            "expression": expression,
            "returnByValue": True,
            "awaitPromise": True,
        }
        if context_id is not None:
            params["contextId"] = context_id
        result = self.call("Runtime.evaluate", params)
        if "exceptionDetails" in result:
            details = result["exceptionDetails"]
            raise RuntimeError(
                f"JavaScript exception: {details.get('text')} "
                f"{details.get('exception', {}).get('description', '')}".strip()
            )
        return result.get("result", {}).get("value")


def click_element(cdp: CDP, selector: str) -> None:
    rect = cdp.evaluate(
        f"""(() => {{
          const element = document.querySelector({json.dumps(selector)});
          if (!element) throw new Error('missing element: {selector}');
          element.scrollIntoView({{ block: 'center' }});
          const box = element.getBoundingClientRect();
          return {{ x: box.x + box.width / 2, y: box.y + box.height / 2 }};
        }})()"""
    )
    for event_type in ("mousePressed", "mouseReleased"):
        cdp.call(
            "Input.dispatchMouseEvent",
            {
                "type": event_type,
                "x": rect["x"],
                "y": rect["y"],
                "button": "left",
                "clickCount": 1,
            },
        )


def wait_for(
    cdp: CDP,
    expression: str,
    predicate=lambda value: bool(value),
    timeout: int = 30,
    description: str = "",
    context_id: int | None = None,
):
    deadline = time.monotonic() + timeout
    last_value = None
    last_error = None
    while time.monotonic() < deadline:
        try:
            last_value = cdp.evaluate(expression, context_id=context_id)
            if predicate(last_value):
                return last_value
        except Exception as error:  # noqa: BLE001 - context resets during navigation
            last_error = error
        time.sleep(0.25)
    raise AssertionError(
        f"Timed out waiting for {description or expression}; "
        f"last value={last_value!r}, last error={last_error!r}"
    )


def navigate(cdp: CDP, url: str, title_contains: str, timeout: int = 30) -> None:
    try:
        result = cdp.call("Page.navigate", {"url": url})
    except Exception as error:  # noqa: BLE001
        print(f"Page.navigate({url}) raised: {error}", flush=True)
        result = {}
    if result.get("errorText"):
        print(f"Page.navigate({url}) errorText: {result['errorText']}", flush=True)
    try:
        wait_for(
            cdp,
            "document.readyState === 'complete' && location.href.split('#')[0] === "
            + json.dumps(url)
            + " ? document.title : ''",
            predicate=lambda value: title_contains in str(value),
            timeout=timeout,
            description=f"navigation to {url} ({title_contains})",
        )
    except AssertionError:
        try:
            state = cdp.evaluate(
                "({ href: location.href, title: document.title, ready: document.readyState, "
                "body: (document.body?.innerText || '').slice(0, 300) })"
            )
            print(f"navigation diagnostic for {url}: {state!r}", flush=True)
        except Exception as error:  # noqa: BLE001
            print(f"navigation diagnostic for {url} failed: {error}", flush=True)
        raise


def local_websocket_url(websocket_url: str, local_port: int) -> str:
    parsed = urllib.parse.urlparse(websocket_url)
    url = f"ws://127.0.0.1:{local_port}{parsed.path}"
    if parsed.query:
        url += f"?{parsed.query}"
    return url


def child_frames(tree: dict) -> list[dict]:
    frames: list[dict] = []
    stack = [tree.get("frameTree", tree)]
    while stack:
        node = stack.pop()
        frame = node.get("frame")
        if frame:
            frames.append(frame)
        stack.extend(node.get("childFrames", []))
    return frames


def main() -> int:
    if len(sys.argv) > 1:
        print(f"APK under test: {os.path.basename(sys.argv[1])}")
    wait_for_boot()
    launch_app()

    endpoint = DevToolsEndpoint()
    cdp = None
    try:
        target = endpoint.target_for()
        target_url = target.get("url", "")
        if "https://appassets.androidplatform.net/assets/index.html" not in target_url:
            raise AssertionError(f"unexpected initial WebView target: {target_url}")
        cdp = CDP(local_websocket_url(target["webSocketDebuggerUrl"], target["_localPort"]))
        cdp.call("Runtime.enable")
        cdp.call("Page.enable")

        # 1. Bundled observatory root and Android bridge.
        wait_for(cdp, "document.readyState === 'complete' && document.title.length > 0",
                 description="root page load")
        specs_raw = cdp.evaluate("window.AndroidPocketBridge.getDeviceSpecs()")
        specs = json.loads(specs_raw)
        assert str(specs.get("platform", "")).startswith("Android Native APK v"), specs
        assert int(specs.get("sdk", 0)) >= 24, specs
        probe = json.loads(cdp.evaluate("window.AndroidPocketBridge.runNativeDemoProbe()"))
        assert probe.get("demo_only") is True and probe.get("certified") is False, probe
        root_title = cdp.evaluate("document.title")
        print(f"root WebView OK: {root_title!r}; bridge SDK {specs['sdk']}")

        # 2. Academy: seven lessons, check completion, export/import in WebView.
        navigate(cdp, "https://appassets.androidplatform.net/assets/academy/index.html", "Neuralese Academy")
        wait_for(
            cdp,
            "document.querySelectorAll('#academy-nav a').length === 7 "
            "&& document.querySelector('[data-lesson-title]')?.textContent === 'Trạng thái vectơ'",
            description="seven Academy lessons and initial lesson",
        )
        def click_next(expected_hash: str) -> None:
            cdp.evaluate("document.querySelector('#academy-next [data-action=\"next\"]').click()")
            wait_for(
                cdp,
                "location.hash",
                predicate=lambda value: value == expected_hash,
                description=f"Academy navigation to {expected_hash}",
            )

        # Complete all seven lessons through the same DOM controls a learner uses.
        cdp.evaluate(
            """(() => {
              const input = document.getElementById('vector-x');
              input.value = '4';
              input.dispatchEvent(new Event('input', { bubbles: true }));
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('1 / 7')",
            description="lesson 1 (vectors) completion",
        )
        click_next("#lesson/relay")
        cdp.evaluate(
            """(() => {
              document.querySelectorAll('#academy-experiment input[type="checkbox"]')[0].click();
              document.querySelectorAll('#academy-experiment input[type="checkbox"]')[2].click();
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('2 / 7')",
            description="lesson 2 (relay) completion",
        )
        click_next("#lesson/wire")
        cdp.evaluate(
            """(() => {
              document.querySelector('#academy-experiment input[type="checkbox"]').click();
              const before = document.getElementById('wire-before');
              before.value = 'accepted';
              before.dispatchEvent(new Event('change', { bubbles: true }));
              const after = document.getElementById('wire-after');
              after.value = 'rejected';
              after.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('3 / 7')",
            description="lesson 3 (wire frames) completion",
        )
        click_next("#lesson/firewall")
        cdp.evaluate(
            """(() => {
              document.querySelector('input[name="firewall-conclusion"][value="scoped-probe"]').click();
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('4 / 7')",
            description="lesson 4 (firewall) completion",
        )
        click_next("#lesson/evidence")
        cdp.evaluate(
            """(() => {
              const card = document.getElementById('evidence-card');
              card.value = '0';
              card.dispatchEvent(new Event('change', { bubbles: true }));
              document.querySelector('input[name="evidence-answer"]').click();
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('5 / 7')",
            description="lesson 5 (evidence cards) completion",
        )
        click_next("#lesson/depth")
        cdp.evaluate(
            """(() => {
              let target = document.getElementById('depth-target');
              target.value = '8';
              target.dispatchEvent(new Event('change', { bubbles: true }));
              target = document.getElementById('depth-target');
              target.value = '24';
              target.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('6 / 7')",
            description="lesson 6 (depth) completion",
        )
        click_next("#lesson/multislot")
        cdp.evaluate(
            """(() => {
              document.querySelector('input[name="multislot-mode"][value="k4"]').click();
              document.querySelector('input[name="multislot-mode"][value="repeat"]').click();
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('7 / 7')",
            description="lesson 7 (multislot) completion",
        )
        click_next("#lesson/multislot")
        wait_for(
            cdp,
            "document.getElementById('academy-checkpoint')?.textContent || ''",
            predicate=lambda value: "Đã hoàn thành" in str(value),
            description="Academy completion checkpoint",
        )

        cdp.evaluate("document.getElementById('academy-export').click()")
        exported = wait_for(
            cdp,
            "document.getElementById('academy-transfer-json')?.value || ''",
            predicate=lambda value: "neuralese-academy-progress" in str(value)
            and "multislot" in str(value),
            description="progress JSON export in WebView",
        )
        parsed_export = json.loads(exported)
        assert len(parsed_export["progress"]["completedLessons"]) == 7, parsed_export
        cdp.evaluate("document.getElementById('academy-download').click()")
        save_status = wait_for(
            cdp,
            "document.getElementById('academy-transfer-status')?.textContent || ''",
            predicate=lambda value: "Download/NeuraleseAcademy" in str(value),
            description="native Android progress JSON save",
        )
        assert "neuralese-academy-progress.json" in save_status, save_status
        saved_raw = adb(
            "shell",
            "cat",
            "/sdcard/Download/NeuraleseAcademy/neuralese-academy-progress.json",
            check=False,
        )
        saved_json = json.loads(saved_raw)
        assert saved_json == parsed_export, saved_json
        adb("shell", "rm", "-rf", "/sdcard/Download/NeuraleseAcademy", check=False)
        cdp.evaluate("document.getElementById('academy-close-transfer').click()")
        cdp.evaluate("document.getElementById('academy-reset').click()")
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('0 / 7')",
            description="Academy reset",
        )
        cdp.evaluate("document.getElementById('academy-import').click()")
        # Exercise the native WebChromeClient file chooser end-to-end: put an
        # exported JSON file in Download, click the file input with a real CDP
        # mouse gesture, select the file in DocumentsUI, and apply the import.
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as handle:
            handle.write(exported)
            local_export = handle.name
        try:
            adb("push", local_export, "/sdcard/Download/neuralese-smoke-progress.json")
        finally:
            os.unlink(local_export)
        adb(
            "shell",
            "am",
            "broadcast",
            "-a",
            "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
            "-d",
            "file:///sdcard/Download/neuralese-smoke-progress.json",
            check=False,
        )
        click_element(cdp, "#academy-import-file")
        chooser = wait_resumed(
            lambda line: "neuralesepocketlab" not in line
            and any(key in line for key in ("documentsui", "DocumentsActivity", "ResolverActivity", "ChooserActivity")),
            "Android system file chooser",
        )
        print(f"native file chooser opened: {chooser.split('u0 ')[-1].split(' ')[0]}")

        def document_picker_point(needle: str):
            adb("shell", "uiautomator", "dump", "/sdcard/window.xml", check=False)
            xml = adb("shell", "cat", "/sdcard/window.xml", check=False)
            if "<hierarchy" not in xml:
                return None
            try:
                root = ET.fromstring(xml)
            except ET.ParseError:
                return None
            parents = {child: parent for parent in root.iter() for child in parent}
            for node in root.iter("node"):
                for attr in ("text", "content-desc"):
                    if needle in node.attrib.get(attr, ""):
                        target = node
                        ancestor = parents.get(node)
                        while ancestor is not None:
                            if ancestor.attrib.get("clickable") == "true":
                                target = ancestor
                                break
                            ancestor = parents.get(ancestor)
                        match = re.match(
                            r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",
                            target.attrib.get("bounds", ""),
                        )
                        if match:
                            x1, y1, x2, y2 = map(int, match.groups())
                            return (x1 + x2) // 2, (y1 + y2) // 2
            return None

        deadline = time.monotonic() + 20
        point = None
        while time.monotonic() < deadline:
            point = document_picker_point("neuralese-smoke-progress")
            if point:
                break
            time.sleep(0.5)
        if not point:
            # DocumentsUI often opens on "Recent", which may not index a freshly
            # pushed file. Tap the roots drawer button and browse Downloads.
            roots_point = None
            roots_deadline = time.monotonic() + 10
            while time.monotonic() < roots_deadline:
                for label in (
                    "Show roots",
                    "Open navigation drawer",
                    "Navigation drawer",
                    "Hiện gốc",
                ):
                    roots_point = document_picker_point(label)
                    if roots_point:
                        break
                if roots_point:
                    break
                time.sleep(0.5)
            if roots_point:
                adb("shell", "input", "tap", str(roots_point[0]), str(roots_point[1]))
                downloads_point = None
                drawer_deadline = time.monotonic() + 10
                while time.monotonic() < drawer_deadline:
                    downloads_point = (
                        document_picker_point("Downloads")
                        or document_picker_point("Tải xuống")
                    )
                    if downloads_point:
                        break
                    time.sleep(0.5)
                if downloads_point:
                    adb("shell", "input", "tap", str(downloads_point[0]), str(downloads_point[1]))
                    deadline = time.monotonic() + 15
                    while time.monotonic() < deadline:
                        point = document_picker_point("neuralese-smoke-progress")
                        if point:
                            break
                        time.sleep(0.5)
        if not point:
            xml_snippet = adb("shell", "cat", "/sdcard/window.xml", check=False)[:6000]
            raise AssertionError(f"pushed file not visible in Android document picker: {xml_snippet}")
        returned = False
        for _ in range(4):
            point = document_picker_point("neuralese-smoke-progress")
            if point:
                adb("shell", "input", "tap", str(point[0]), str(point[1]))
                try:
                    wait_resumed(
                        lambda line: PACKAGE in line,
                        "return to Pocket Lab after selecting file",
                        timeout=8,
                    )
                    returned = True
                    break
                except AssertionError:
                    pass
            time.sleep(0.5)
        if not returned:
            raise AssertionError("native document picker did not return after selecting file")
        wait_for(
            cdp,
            "document.getElementById('academy-transfer-json')?.value || ''",
            predicate=lambda value: "neuralese-academy-progress" in str(value),
            description="progress JSON file load from native picker in WebView",
        )
        cdp.evaluate("document.getElementById('academy-apply-import').click()")
        wait_for(
            cdp,
            "document.getElementById('academy-progress')?.textContent.includes('7 / 7') "
            "&& (localStorage.getItem('neuralese.academy.progress.v1') || '').includes('multislot')",
            description="progress JSON import in WebView",
        )
        print("Academy WebView OK: all 7 lesson checks, export/import")

        # 3. Full C01-C56 Claim Explorer, search and status filter in the WebView.
        navigate(cdp, "https://appassets.androidplatform.net/assets/academy/reference.html", "Thuật ngữ")
        wait_for(
            cdp,
            "document.querySelectorAll('#reference-claims .claim-card').length",
            predicate=lambda value: value == 56,
            description="56 Claim Explorer cards",
        )
        cdp.evaluate(
            """(() => {
              const input = document.getElementById('reference-search');
              input.value = 'C56';
              input.dispatchEvent(new Event('input', { bubbles: true }));
              return true;
            })()"""
        )
        wait_for(
            cdp,
            """(() => {
              const cards = document.querySelectorAll('#reference-claims .claim-card');
              return cards.length > 0 && cards.length < 56 &&
                Boolean(document.querySelector('#reference-claims .claim-card[data-claim-id="C56"]'));
            })()""",
            description="Claim Explorer search filter",
        )
        cdp.evaluate(
            """(() => {
              const input = document.getElementById('reference-search');
              input.value = '';
              input.dispatchEvent(new Event('input', { bubbles: true }));
              const status = document.getElementById('reference-status');
              status.value = 'demo';
              status.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            })()"""
        )
        wait_for(
            cdp,
            """(() => {
              const cards = document.querySelectorAll('#reference-claims .claim-card');
              return cards.length > 0 && cards.length < 56 &&
                [...cards].every(card => card.querySelector('.academy-status')?.textContent.includes('demo'));
            })()""",
            description="Claim Explorer demo status filter",
        )
        print("Claim Explorer WebView OK: 56 cards, C56 search, demo filter")

        # 4. Appendix renders offline and recalculates layer remaining.
        navigate(cdp, "https://appassets.androidplatform.net/assets/academy/appendix.html", "Advanced appendix")
        wait_for(
            cdp,
            "document.getElementById('appendix-remaining')?.textContent || ''",
            predicate=lambda value: str(value).strip() == "13",
            description="appendix initial remaining layers",
        )
        cdp.evaluate(
            """(() => {
              const target = document.getElementById('appendix-target');
              target.value = '24';
              target.dispatchEvent(new Event('change', { bubbles: true }));
              return true;
            })()"""
        )
        wait_for(
            cdp,
            "document.getElementById('appendix-remaining')?.textContent || ''",
            predicate=lambda value: str(value).strip() == "5",
            description="appendix recalculated remaining layers",
        )

        # 5. Lab page and its bundled root iframe.
        navigate(cdp, "https://appassets.androidplatform.net/assets/academy/lab.html", "Explore the lab")
        wait_for(
            cdp,
            "document.getElementById('lab-frame')?.getAttribute('src') || ''",
            predicate=lambda value: value == "../index.html",
            description="lab iframe source",
        )
        frame_id = None
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            tree = cdp.call("Page.getFrameTree")
            for frame in child_frames(tree):
                frame_url = frame.get("url", "")
                if frame_url == "https://appassets.androidplatform.net/assets/index.html" or frame_url.endswith(
                    "/assets/index.html"
                ):
                    frame_id = frame.get("id")
                    break
            if frame_id:
                break
            time.sleep(0.25)
        assert frame_id, "lab iframe did not load /assets/index.html"
        try:
            world = cdp.call(
                "Page.createIsolatedWorld",
                {"frameId": frame_id, "worldName": "pocket-lab-smoke"},
            )
            context_id = world["executionContextId"]
            iframe_title = wait_for(
                cdp,
                "document.readyState === 'complete' ? document.title : ''",
                predicate=lambda value: bool(str(value).strip()),
                timeout=15,
                description="lab iframe document title",
                context_id=context_id,
            )
            print(f"lab WebView OK: iframe title {iframe_title!r}")
        except Exception as error:  # noqa: BLE001 - frame URL check already passed
            print(f"lab WebView iframe loaded; isolated-world title unavailable: {error}")

        print(
            "android WebView smoke OK: signed APK launch, bridge, Academy, "
            "Claim Explorer, appendix, lab iframe"
        )
        return 0
    finally:
        if cdp is not None:
            cdp.close()
        endpoint.close()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # noqa: BLE001
        print(f"android WebView smoke FAILED: {exc}", file=sys.stderr)
        raise SystemExit(1)
