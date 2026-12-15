# Serves the static build. Build first: pnpm --filter ops-console build
FROM node:lts-slim
WORKDIR /app
RUN npm install -g pnpm@11.21.0
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN pnpm add -g serve
COPY dist/ /app/
EXPOSE 80
CMD ["serve", "-s", "/app", "-l", "80"]
