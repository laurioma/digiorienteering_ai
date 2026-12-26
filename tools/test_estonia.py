"""Check the survey tools. Needs requirements-estonia.txt; skipped without it."""
import unittest

import numpy as np

try:
    import estonia
except ImportError as error:
    raise unittest.SkipTest(f'Survey tools need requirements-estonia.txt ({error.name})')

READY = (estonia.CACHE/'region.db').exists()


class GridTest(unittest.TestCase):
    @unittest.skipUnless(READY, 'No prepared survey cache')
    def test_two_kilometres_use_two_metre_heights(self):
        cm = np.array(estonia.extract(59.38,24.63,2000)['cm'])
        self.assertEqual(cm.size, 1001**2)
        half = np.array(estonia.extract(59.38,24.63,1000)['cm']).reshape(501,501)
        # Both grids share every second node of the smaller square.
        self.assertLessEqual(np.abs(cm.reshape(1001,1001)[250:751,250:751]-half).max(), 1)
