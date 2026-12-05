import unittest
from unittest.mock import patch

from provision_turn import LOCAL_URLS, existing_secret, legacy_configuration, provision, render_config, settings_for


class TurnProvisionTests(unittest.TestCase):
    def test_managed_config_has_expiring_auth_and_restricts_private_relays(self):
        secret = 'fixture-credential-with-at-least-24-chars'
        config = render_config(secret, '203.0.113.1', '192.168.10.4')
        self.assertIn('external-ip=203.0.113.1/192.168.10.4', config)
        self.assertIn('denied-peer-ip=127.0.0.0-127.255.255.255', config)
        self.assertIn('denied-peer-ip=192.168.0.0-192.168.255.255', config)
        self.assertIn('no-tcp-relay', config)
        self.assertIn('no-cli', config)
        self.assertEqual(existing_secret(settings_for(config), '203.0.113.1', '192.168.10.4'), secret)
        self.assertNotIn(secret, LOCAL_URLS)

    def test_existing_unverified_config_cannot_be_reused(self):
        values = settings_for(render_config('fixture-credential-with-at-least-24-chars', '203.0.113.1', '192.168.10.4'))
        with self.assertRaises(ValueError):
            existing_secret({**values, 'no-auth': ''}, '203.0.113.1', '192.168.10.4')
        with self.assertRaises(ValueError):
            existing_secret(values, '203.0.113.2', '192.168.10.4')

    @patch('provision_turn.public_and_local')
    @patch('provision_turn.root_file')
    @patch('provision_turn.ENV')
    def test_existing_external_settings_do_not_touch_coturn(self, env, root_file, addresses):
        env.read_text.return_value = 'MLKINO_TURN_SECRET=fixture-external-shared-secret\nMLKINO_TURN_URLS=turns:relay.example.test:443\n'
        provision()
        addresses.assert_not_called()
        root_file.assert_called_once_with(env)

    def test_legacy_config_detection_is_limited_to_the_previous_mlkino_setup(self):
        values = settings_for('''
            listening-ip=212.80.20.75
            relay-ip=212.80.20.75
            min-port=49160
            max-port=49260
            realm=api.mlkino.com
            server-name=api.mlkino.com
            use-auth-secret
            no-cli
        ''')
        self.assertTrue(legacy_configuration(values))
        self.assertFalse(legacy_configuration({**values, 'server-name': 'external.example.test'}))
