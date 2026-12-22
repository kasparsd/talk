ARG BASE_IMAGE=talk:lab-base
FROM ${BASE_IMAGE}
USER root
RUN apk add --no-cache iproute2-tc
USER node
