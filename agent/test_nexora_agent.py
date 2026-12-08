import argparse
import json
import tempfile
import threading
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from nexora_agent import AgentServer, get_agent_id, parse_origin


class AgentHelpersTests(unittest.TestCase):
    def test_agent_id_is_created_once_and_persisted(self):
        with tempfile.TemporaryDirectory() as directory:
            identity_file = Path(directory) / "agent-id"
            first = get_agent_id(identity_file)
            second = get_agent_id(identity_file)
            self.assertEqual(first, second)
            self.assertEqual(str(uuid.UUID(first)), first)

    def test_origin_requires_loopback_and_normalizes_trailing_slash(self):
        self.assertEqual(parse_origin("http://localhost:3000/"), "http://localhost:3000")
        self.assertEqual(parse_origin("http://127.0.0.1:3000"), "http://127.0.0.1:3000")
        with self.assertRaises(argparse.ArgumentTypeError):
            parse_origin("https://example.com")

    def test_inventory_endpoint_checks_origin_and_request_header(self):
        allowed_origin = "http://localhost:3000"
        agent_id = "123e4567-e89b-42d3-a456-426614174000"
        server = AgentServer(("127.0.0.1", 0), allowed_origin, agent_id)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        endpoint = f"http://127.0.0.1:{server.server_port}/v1/inventory"
        try:
            with patch("nexora_agent.collect_inventory", return_value={"agentId": agent_id}) as scan:
                request = Request(endpoint, headers={
                    "Origin": allowed_origin,
                    "X-Nexora-Request": "hardware-inventory",
                })
                with urlopen(request, timeout=2) as response:
                    self.assertEqual(response.status, 200)
                    self.assertEqual(json.load(response)["agentId"], agent_id)
                    self.assertEqual(response.headers["Access-Control-Allow-Origin"], allowed_origin)
                scan.assert_called_once_with(agent_id)

                with self.assertRaises(HTTPError) as denied:
                    urlopen(Request(endpoint, headers={
                        "Origin": "http://attacker.example",
                        "X-Nexora-Request": "hardware-inventory",
                    }), timeout=2)
                self.assertEqual(denied.exception.code, 403)

                with self.assertRaises(HTTPError) as throttled:
                    urlopen(Request(endpoint, headers={
                        "Origin": allowed_origin,
                        "X-Nexora-Request": "hardware-inventory",
                    }), timeout=2)
                self.assertEqual(throttled.exception.code, 429)
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=2)


if __name__ == "__main__":
    unittest.main()
