# Jenkins controller for the lab.
# Starts from the official LTS image and adds:
#   - the Docker CLI, so pipelines can run containers on the host's Docker
#   - a fixed set of plugins (plugins.txt), so every student gets the same lab
FROM jenkins/jenkins:lts-jdk21

USER root

# Docker CLI and the buildx plugin, copied from the official images.
# Only the client: the Docker daemon is the RHEL host's, reached through
# the socket that docker-compose.yml mounts.
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker/buildx-bin:latest /buildx /usr/libexec/docker/cli-plugins/docker-buildx

USER jenkins
COPY --chown=jenkins:jenkins plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt
