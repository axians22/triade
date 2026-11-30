"""Tests for triade_entry.py (our code only; nothing from MoneyPrinterTurbo runs). python3 -m unittest -v"""

import json
import os
import tempfile
import types
import unittest

import triade_entry


class KeysFileTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.keys = os.path.join(self.dir, "keys.json")
        triade_entry.KEYS_FILE = self.keys

    def write(self, data):
        with open(self.keys, "w", encoding="utf-8") as f:
            f.write(data if isinstance(data, str) else json.dumps(data))

    def test_reads_the_current_key_on_every_call(self):
        material = types.SimpleNamespace(get_api_key=lambda k: f"original:{k}")
        triade_entry.patch_material(material)
        self.write({"pexels": "first-key"})
        self.assertEqual(material.get_api_key("pexels_api_keys"), "first-key")
        self.write({"pexels": "second-key", "pixabay": " pix "})
        self.assertEqual(material.get_api_key("pexels_api_keys"), "second-key")
        self.assertEqual(material.get_api_key("pixabay_api_keys"), "pix")

    def test_other_config_keys_use_the_original_lookup(self):
        material = types.SimpleNamespace(get_api_key=lambda k: f"original:{k}")
        triade_entry.patch_material(material)
        self.assertEqual(material.get_api_key("coverr_api_keys"), "original:coverr_api_keys")

    def test_missing_file_bad_json_or_empty_key_raise_a_clear_error(self):
        material = types.SimpleNamespace(get_api_key=lambda k: k)
        triade_entry.patch_material(material)
        with self.assertRaisesRegex(ValueError, "pexels key in the Tríade admin page"):
            material.get_api_key("pexels_api_keys")
        for bad in ["not json", "[]", json.dumps({"pexels": ""}), json.dumps({"pexels": 3})]:
            self.write(bad)
            with self.assertRaises(ValueError):
                material.get_api_key("pexels_api_keys")


class ConfigTest(unittest.TestCase):
    def test_writes_the_api_key_listen_address_and_no_stock_keys(self):
        path = os.path.join(tempfile.mkdtemp(), "config.toml")
        os.environ["FACTORY_API_KEY"] = 'k"ey-' + "x" * 40
        triade_entry.write_config(path)
        text = open(path, encoding="utf-8").read()
        self.assertIn('listen_host = "0.0.0.0"', text)
        self.assertIn("listen_port = 8080", text)
        self.assertIn('api_key = "k\\"ey-' + "x" * 40 + '"', text)
        self.assertIn("pexels_api_keys = []", text)
        self.assertEqual(os.stat(path).st_mode & 0o777, 0o600)

    def test_refuses_a_short_api_key(self):
        os.environ["FACTORY_API_KEY"] = "short"
        with self.assertRaises(SystemExit):
            triade_entry.write_config(os.path.join(tempfile.mkdtemp(), "config.toml"))


if __name__ == "__main__":
    unittest.main()
