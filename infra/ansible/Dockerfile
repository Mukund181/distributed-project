FROM python:3.13-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

RUN pip install --no-cache-dir "ansible-core>=2.17,<2.20" boto3 botocore awscli

RUN curl -fsSL \
      https://s3.amazonaws.com/session-manager-downloads/plugin/latest/ubuntu_64bit/session-manager-plugin.deb \
      -o /tmp/session-manager-plugin.deb \
    && dpkg -i /tmp/session-manager-plugin.deb \
    && rm /tmp/session-manager-plugin.deb

WORKDIR /runner
COPY requirements.yml ./requirements.yml
RUN ansible-galaxy collection install -r requirements.yml
