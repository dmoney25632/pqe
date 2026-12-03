FROM node:20-bookworm
RUN apt-get update && apt-get install -y openssh-client openssl
RUN ssh-keygen -t rsa -b 2048 -N "" -f /root/.ssh/id_rsa # pqe-expect: ssh-rsa@high
RUN openssl req -x509 -newkey rsa:2048 -nodes -keyout /srv/key.pem -out /srv/cert.pem -subj "/CN=localhost" # pqe-expect: rsa@high
COPY . /srv
CMD ["node", "/srv/src/server/tls.js"]
