import unittest
from pathlib import Path


class ProviderControlsTest(unittest.TestCase):
    def test_claude_is_an_in_app_provider_control(self):
        static = Path(__file__).parent / "static"
        markup = (static / "index.html").read_text()
        script = (static / "ui.js").read_text()

        self.assertIn('<button id="claude">Claude</button>', markup)
        self.assertIn("claude: '<svg", script)
        self.assertIn('document.querySelector("#claude")?.addEventListener("click"', script)
        self.assertIn("window.workspaceFeatures?.chooseClaude()", script)
        self.assertNotIn("https://claude.ai/", script)
        self.assertNotIn("claude-chat-link", script)


if __name__ == "__main__":
    unittest.main()
