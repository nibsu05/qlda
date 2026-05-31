FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y ffmpeg && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

ENV PYTHONUNBUFFERED=1

EXPOSE 8000 8001

# Chạy 2 API trong cùng container (MVP): whisper_api:8000, diarize_api:8001
CMD ["sh", "-c", "uvicorn app.whisper_api:app --host 0.0.0.0 --port 8000 & uvicorn app.diarize_api:app --host 0.0.0.0 --port 8001"]
