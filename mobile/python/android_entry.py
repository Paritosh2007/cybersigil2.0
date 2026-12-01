"""Called from MainActivity.java (through Chaquopy) when the app starts."""
import os


def start(files_dir):
    base = os.path.join(files_dir, "cybersigil")
    os.makedirs(base, exist_ok=True)
    os.environ["CYBERSIGIL_DATA"] = base
    os.environ.setdefault("HOME", files_dir)
    os.environ.setdefault("TMPDIR", os.path.join(files_dir, "tmp"))
    os.makedirs(os.environ["TMPDIR"], exist_ok=True)
    import android_server

    android_server.serve()
