# Molnimporten som en liten container. Byggs från repo-roten:
#   docker build -f molnimport/Dockerfile -t molnimport .
# Kör två processer (molnimport/start.py): mottagningen (OneDrive → inkorgen) och skuggläget (inkorgen → schemat skugga
# med datorns egen import). Skuggläget rör aldrig appens riktiga tabeller.
FROM python:3.13-slim
WORKDIR /app
COPY molnimport/requirements.txt molnimport/requirements.txt
RUN pip install --no-cache-dir -r molnimport/requirements.txt
COPY skogsmaskin_import_version_6.py objekt_koppling.py ./
COPY molnimport/ molnimport/
USER nobody
CMD ["python", "-m", "molnimport.start"]
