# syntax=docker/dockerfile:1
# PINProof 서버 이미지. 저장소 루트에서 빌드한다(서버가 packages/shared 의 제품 이름을 읽고, apps/web 의 PINProof Archive 를 빌드해 함께 넣는다).
#   docker build -f apps/server/Dockerfile -t ghcr.io/haekii-studio/pinproof-server:dev .
# 설치 · 갱신 · 백업은 docs/guides/server.md, 동작 원리는 docs/architecture/server.md 에 있다.

# node:sqlite 가 22.13 부터 플래그 없이 동작한다. 릴리스 워크플로와 같은 메이저를 쓴다.
ARG NODE_VERSION=24

# 서버 주소에서 여는 PINProof Archive 를 빌드한다. 결과는 아키텍처와 상관없어 빌드하는 장비에서 한 번만 돈다.
# 설치 스크립트는 확장프로그램 준비용이라 돌리지 않는다. 타입 검사는 PR 검사의 check 가 한다.
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION}-alpine AS web
WORKDIR /src
COPY package.json package-lock.json ./
COPY apps/extension/package.json apps/extension/package.json
COPY apps/runner/package.json apps/runner/package.json
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN npm ci --workspace=@pinproof/web --ignore-scripts --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN cd apps/web && npx vite build

# 서버가 읽는 파일만 모은다. 서버는 외부 패키지를 쓰지 않아 실행 이미지에는 node_modules 가 없다.
FROM node:${NODE_VERSION}-alpine AS app
WORKDIR /app
COPY packages/shared/src/brand.mjs packages/shared/src/brand.mjs
COPY apps/server/package.json apps/server/package.json
COPY apps/server/bin apps/server/bin
COPY apps/server/src apps/server/src
COPY --from=web /src/apps/web/dist apps/web/dist

# 이미지 안의 Node 로 단위 테스트를 돌린다. 릴리스 워크플로가 --target test 로 실행한다.
FROM app AS test
COPY apps/server/test apps/server/test
RUN cd apps/server && npm test

FROM node:${NODE_VERSION}-alpine AS runtime
ARG VERSION=dev
LABEL org.opencontainers.image.title="pinproof-server" \
      org.opencontainers.image.description="넘긴 항목의 원문을 받아 쌓고 에이전트가 MCP 로 읽는 셀프호스팅 PINProof 서버" \
      org.opencontainers.image.source="https://github.com/haekii-studio/pinproof" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"

ENV NODE_ENV=production \
    PINPROOF_DATA_DIR=/data \
    PINPROOF_HOST=0.0.0.0 \
    PINPROOF_PORT=8787 \
    NODE_OPTIONS=--disable-warning=ExperimentalWarning

COPY --from=app /app /app
# 데이터 폴더는 node 사용자가 쓰게 미리 만들어 둔다. 새 이름 볼륨은 이 소유자를 물려받는다.
# exec 로 바꿔 Node 가 PID 1 이 되어야 docker stop 의 SIGTERM 을 받아 DB 를 닫고 끝난다.
RUN mkdir -p /data && chown node:node /data \
 && printf '#!/bin/sh\nexec node /app/apps/server/bin/pinproof-server.mjs "$@"\n' > /usr/local/bin/pinproof-server \
 && chmod 755 /usr/local/bin/pinproof-server

USER node
WORKDIR /data
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PINPROOF_PORT}/health" || exit 1

ENTRYPOINT ["pinproof-server"]
CMD ["start"]
