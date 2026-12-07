"""Exercise the installer as a terminal user without external dependencies."""
import os
from pathlib import Path
import pty
import re
import select
import subprocess
import tempfile
import time

CLI = Path(__file__).resolve().parents[1] / 'bin/ultimate-frontend.mjs'


def expect(fd, marker):
    end = time.monotonic() + 8
    output = b''
    while marker not in output:
        timeout = end - time.monotonic()
        assert timeout > 0 and select.select([fd], [], [], timeout)[0], output
        output += os.read(fd, 4096)
    return output


def exercise(cancel, scope=b'\n'):
    with tempfile.TemporaryDirectory() as project, tempfile.TemporaryDirectory() as home:
        master, slave = pty.openpty()
        env = {**os.environ, 'ULTIMATE_FRONTEND_HOME': home, 'ULTIMATE_FRONTEND_NO_UPDATE_CHECK': '1'}
        try:
            with subprocess.Popen(['node', CLI, 'install'], cwd=project, stdin=slave,
                                  stdout=slave, stderr=slave, env=env) as child:
                try:
                    menu = expect(master, b'Enter to cancel')
                    if not cancel:
                        number = re.search(rb'(\d+)\. claude\s', menu).group(1)
                        os.write(master, b'999\n')
                        expect(master, b'Unknown selection')
                    os.write(master, b'\n' if cancel else number + b',pi,' + number + b'\n')
                    if not cancel:
                        expect(master, b'Where?')
                        os.write(master, b'7\n')
                        expect(master, b'Choose 1, 2 or 3')
                        os.write(master, scope)
                    assert child.wait(timeout=8) == 0
                finally:
                    if child.poll() is None:
                        child.kill()
            root, user = Path(project), Path(home)
            in_project = not cancel and scope in (b'\n', b'1\n', b'3\n')
            in_home = not cancel and scope in (b'2\n', b'3\n')
            assert {p.name for p in root.iterdir()} == ({'.claude', '.pi'} if in_project else set())
            for p in root.iterdir():
                assert (p / 'skills/ultimate-frontend/SKILL.md').is_file()
            if in_home:
                assert (user / '.claude/skills/ultimate-frontend/SKILL.md').is_file()
                assert (user / '.pi/agent/skills/ultimate-frontend/SKILL.md').is_file()
            else:
                assert not (user / '.claude').exists()
        finally:
            os.close(master)
            os.close(slave)


if __name__ == '__main__':
    exercise(cancel=True)
    exercise(cancel=False)
    exercise(cancel=False, scope=b'2\n')
    exercise(cancel=False, scope=b'3\n')
    print('Interactive installation: retry, multi-select, deduplication, scope choice and cancellation passed.')
