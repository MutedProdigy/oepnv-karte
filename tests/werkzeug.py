"""Gemeinsames für die Tests: ein installiertes Chrome oder Chromium, sonst das von Playwright."""
import shutil
CHROME = next(filter(None, map(shutil.which, ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'))), None)
