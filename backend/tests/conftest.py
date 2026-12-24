import os

if os.environ.get("TEST_DATABASE_URL"):      # must be set before app.config is imported
    os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
    os.environ["ADMIN_CODE"] = "test-admin-code-123"
    import tempfile
    os.environ["KEYS_FILE"] = os.path.join(tempfile.mkdtemp(), "keys.json")      # never the real ones
    os.environ["BACKUP_DIR"] = tempfile.mkdtemp()
    os.environ.pop("REDIS_URL", None)
