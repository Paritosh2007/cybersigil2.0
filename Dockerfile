# CYBERSIGIL server: web UI + streaming/download backend in one container.
# docker build -t cybersigil .  &&  docker run -p 8000:8000 -v cybersigil-data:/data -e CYBERSIGIL_TOKEN=pick-a-key cybersigil
FROM node:20-slim AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
# yt-dlp needs a JavaScript runtime to solve YouTube's signature checks: reuse Node 20 from the stage above
COPY --from=ui /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY --from=ui /ui/dist frontend/dist
ENV CYBERSIGIL_HOST=0.0.0.0 CYBERSIGIL_PORT=8000 CYBERSIGIL_DATA=/data PYTHONUNBUFFERED=1
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["python", "backend/main.py"]
