"""
app/__init__.py
---------------
Flask application factory.

The factory pattern lets us create the app with different configs
(e.g. testing vs. production) without module-level side effects.
"""

from flask import Flask
from flask_sqlalchemy import SQLAlchemy
from config import Config

# Create the SQLAlchemy instance here so models can import it
# without causing circular imports.
db = SQLAlchemy()


def create_app(config_class=Config):
    """Create and configure the Flask application."""
    app = Flask(__name__)
    app.config.from_object(config_class)

    # Attach SQLAlchemy to this app instance
    db.init_app(app)

    # Register all routes from routes.py
    from app.routes import main
    app.register_blueprint(main)

    return app
