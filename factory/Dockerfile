# Tríade "factory": the MoneyPrinterTurbo API, pinned and restricted (ADR 0009).
#
# - Source: the git tag v1.3.11, checked against the exact commit; the build fails on any other commit.
# - Official sources only (the DOCKER_BUILD_MIRROR=default and PIP_USE_OFFICIAL=1 behaviour of the upstream
#   Dockerfile): Debian packages from deb.debian.org (the base image's sources), Python packages from pypi.org.
# - No test/, docs/, webui/, Dockerfiles or compose files in the image; Streamlit is not installed.
# - Runs only the API (triade_entry.py -> uvicorn app.asgi:app on 8080), as a non-root user.
#
# Build: docker build -t triade-factory factory/

FROM python:3.11-slim-trixie AS source

ARG MPT_REPO=https://github.com/harry0703/MoneyPrinterTurbo.git
ARG MPT_TAG=v1.3.11
ARG MPT_COMMIT=3482168e8958a73c48656634c750a5ce459224df

RUN apt-get update \
    && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Clone the tag, check the commit, drop what the API does not need (and the Streamlit packages).
RUN set -eu; \
    git clone --depth 1 --branch "$MPT_TAG" "$MPT_REPO" /src; \
    actual="$(git -C /src rev-parse HEAD)"; \
    if [ "$actual" != "$MPT_COMMIT" ]; then \
        echo "MoneyPrinterTurbo $MPT_TAG is commit $actual, expected $MPT_COMMIT: refusing to build" >&2; \
        exit 1; \
    fi; \
    rm -rf /src/.git /src/.github /src/test /src/docs /src/webui /src/webui.sh /src/webui.bat \
        /src/Dockerfile /src/Dockerfile.* /src/docker-compose*.yml /src/app/launcher.py; \
    grep -v -E '^(streamlit|streamlit-tour)==' /src/requirements.txt > /src/requirements.api.txt


FROM python:3.11-slim-trixie

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_INDEX_URL=https://pypi.org/simple \
    UV_INDEX_URL=https://pypi.org/simple \
    UV_HTTP_TIMEOUT=60 \
    PYTHONPATH=/MoneyPrinterTurbo

# ffmpeg from the official Debian mirror (the base image's default sources).
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /MoneyPrinterTurbo

# uv from PyPI (upstream copies it from ghcr.io): it applies requirements-security.txt as overrides
# (Pillow 13 despite MoviePy's Pillow<12 cap), exactly like the upstream build.
COPY --from=source /src/requirements.api.txt /src/requirements-security.txt ./
RUN pip install --no-cache-dir uv==0.12.12 \
    && uv pip install --system --no-cache --overrides requirements-security.txt \
        -r requirements.api.txt 'setuptools>=82.0.1' 'wheel>=0.46.2' \
    && pip uninstall -y uv

COPY --from=source /src/ ./
COPY triade_entry.py ./

# Non-root (uid 1000, the usual host user, so the dev bind mounts stay writable).
RUN useradd --uid 1000 --user-group --no-create-home --home-dir /MoneyPrinterTurbo factory \
    && mkdir -p storage/tasks \
    && chown -R factory:factory /MoneyPrinterTurbo
USER factory

EXPOSE 8080
CMD ["python3", "triade_entry.py"]
