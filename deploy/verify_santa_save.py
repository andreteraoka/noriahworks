"""Verify on the staging gateway that a game can resume after a container restart."""
import json
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


BASE = "http://127.0.0.1:18080"


def request(path, *, data=None, token=None, timeout=30):
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(data).encode()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    with urlopen(Request(BASE + path, data=data, headers=headers), timeout=timeout) as response:
        return json.load(response)


def main():
    game = request("/api/decisoes/new", data={"leader": "B", "seed": 4242})
    token = game["token"]
    subprocess.run(
        ["docker", "restart", "--time", "10", "noriahworks-apps-santa-bruma-1"],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    for attempt in range(15):
        try:
            request("/api/versao", timeout=3)
            break
        except (HTTPError, URLError, TimeoutError):
            if attempt == 14:
                raise RuntimeError("Santa Bruma não respondeu após reiniciar.") from None
            time.sleep(2)

    resumed = request("/api/decisoes", token=token)
    if resumed["token"] != token or resumed["revision"] != game["revision"]:
        raise ValueError("A revisão da partida de teste não foi preservada.")
    print("OK Santa Bruma: partida retomada após reiniciar")


if __name__ == "__main__":
    main()
