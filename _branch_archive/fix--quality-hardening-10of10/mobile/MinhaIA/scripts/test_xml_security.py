#!/usr/bin/env python3
"""Regression tests for the XML parser used by validate-source.py."""
import unittest
from defusedxml.ElementTree import fromstring
from defusedxml.common import DTDForbidden, EntitiesForbidden


class SecureXMLTests(unittest.TestCase):
    def test_rejects_document_type_declarations(self):
        xml = '<!DOCTYPE manifest [<!ENTITY x "expanded">]><manifest>&x;</manifest>'
        with self.assertRaises(DTDForbidden):
            fromstring(xml, forbid_dtd=True, forbid_entities=True, forbid_external=True)

    def test_rejects_entity_expansion_even_when_dtd_is_allowed(self):
        xml = '<!DOCTYPE manifest [<!ENTITY x "expanded">]><manifest>&x;</manifest>'
        with self.assertRaises(EntitiesForbidden):
            fromstring(xml, forbid_dtd=False, forbid_entities=True, forbid_external=True)

    def test_accepts_regular_android_style_xml(self):
        xml = '<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:label="MinhaIA" /></manifest>'
        root = fromstring(xml, forbid_dtd=True, forbid_entities=True, forbid_external=True)
        self.assertEqual(root.tag, 'manifest')
        self.assertIsNotNone(root.find('application'))


if __name__ == '__main__':
    unittest.main()
