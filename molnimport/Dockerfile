# Molnimporten som en liten container. Byggs från repo-roten:
#   docker build -f molnimport/Dockerfile -t molnimport .
FROM python:3.13-slim
WORKDIR /app
COPY molnimport/requirements.txt molnimport/requirements.txt
RUN pip install --no-cache-dir -r molnimport/requirements.txt
COPY molnimport/ molnimport/
USER nobody
CMD ["python", "-m", "molnimport.kor"]
