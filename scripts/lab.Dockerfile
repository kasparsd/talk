FROM talk:lab-base
USER root
RUN apk add --no-cache iproute2-tc
USER node
