"""Run from any directory with GODOT pointing to Godot 4.7.2."""
from pathlib import Path
import os, re, subprocess, time, tempfile

os.chdir(Path(__file__).resolve().parents[1])
exe = os.environ.get("GODOT","godot")
base = [exe,"--headless"]
def start(*args):
    return subprocess.Popen(base+list(args),stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)

def finish(proc, role="", limit=45):
    try:
        log = proc.communicate(timeout=limit)[0]
    except subprocess.TimeoutExpired:
        proc.kill()
        print(proc.communicate()[0])
        raise
    print(log,flush=True)
    if proc.returncode or any(x in log for x in ("ERROR:", "WARNING:", "FAIL ")) or (role and "PASS "+role not in log):
        raise RuntimeError(role or "setup")
    if role:
        state = next(x for x in log.splitlines() if x.startswith("STATE "))
        if role == "solo": return state
        digest = next(x for x in log.splitlines() if x.startswith("HASH "))
        if digest.endswith("0000000000000000"): raise RuntimeError("empty hash")
        return state + digest
    return log

def probe(role,mode):
    return start("--script","tests/probe.gd","--",role,str(mode),str(Path(tmp.name)/str(mode)))

if __name__ == "__main__":
    tmp=tempfile.TemporaryDirectory()
    cache=Path(".godot/extension_list.cfg")
    cache.parent.mkdir(exist_ok=True)
    ext="res://addons/purr/purr.gdextension"
    if not cache.exists() or ext not in cache.read_text().splitlines():
        with cache.open("a") as out:
            out.write(ext+"\n")
    finish(start("--import"),limit=240)
    finish(start("--script","tests/build.gd"),limit=180)
    finish(start("--script","tests/status_probe.gd"))
    finish(start("--script","tests/visual_projection_probe.gd"))
    finish(start("--fixed-fps","120","--script","tests/native_geometry_probe.gd"))
    finish(probe("solo",0),"solo")
    for mode in range(5):
        print("MODE",mode,flush=True)
        host=probe("host",mode)
        try:
            time.sleep(1.3)
            client_state=finish(probe("client",mode),"client")
            host_state=finish(host,"host")
            if client_state != host_state or '2 (' not in host_state:
                raise RuntimeError("Different settled states")
        finally:
            if host.poll() is None:
                host.kill()
                host.wait()
    print("SAME_TICK LATENCY",flush=True)
    target=Path(tmp.name)/"same-tick"
    host=start("--script","tests/same_tick_probe.gd","--","host",str(target))
    def witness(log,role):
        attempts=re.findall(r"^ATTEMPTS \[(\d+), (\d+)\] target=(\d+) changes=1 actor=([1-9]\d*)$",log,re.M)
        hashes=re.findall(r"^SAME_TICK_HASH (\d+) ([0-9a-fA-F]{16})$",log,re.M)
        if "PASS same_tick "+role not in log.splitlines() or len(attempts)!=1 or len(hashes)!=1 or attempts[0][0]!=attempts[0][1] or int(attempts[0][0])<int(attempts[0][2]) or hashes[0][1]=="0000000000000000":
            raise RuntimeError("Missing or invalid same-tick witness")
        return (attempts[0],hashes[0])
    try:
        time.sleep(1.3)
        client=witness(finish(start("--script","tests/same_tick_probe.gd","--","client",str(target))),"client")
        if client!=witness(finish(host),"host"):
            raise RuntimeError("Competing-action witnesses differ")
    finally:
        if host.poll() is None:
            host.kill()
            host.wait()
    print("SUITE PASS")
