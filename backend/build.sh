#!/usr/bin/env bash
# Render / Railway build step
set -o errexit
pip install -r requirements.txt
python manage.py collectstatic --no-input
python manage.py migrate --no-input
if [ "${ALLOW_DEMO_SEED:-false}" = "true" ]; then
  python manage.py seed_demo --if-empty
fi
