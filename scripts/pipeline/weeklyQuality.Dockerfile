FROM us-east1-docker.pkg.dev/quest-compendium-1bccf/cloud-run-source-deploy/guide-pipeline@sha256:30ce95a651f07b597c0d697a97951cc320d1926179804cd934aee4f0bc7ddfa0
WORKDIR /app
COPY weeklyQuality.ts scripts/pipeline/weeklyQuality.ts
COPY weeklyQuality.test.ts tests/weeklyQuality.test.ts
RUN node --import tsx tests/weeklyQuality.test.ts
ENTRYPOINT ["node","--import","tsx","scripts/pipeline/weeklyQuality.ts"]
CMD ["--preview"]
