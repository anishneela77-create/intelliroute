import os
import sys

# Add project root to Python path so server.py and its modules import cleanly
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from server import IntelliRouteHandler

handler = IntelliRouteHandler
