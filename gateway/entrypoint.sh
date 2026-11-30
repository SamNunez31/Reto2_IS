#!/bin/sh
# Rellena kong.tmpl.yml con las URLs de los servicios y la API key (variables de entorno) y arranca Kong.
set -eu
: "${UPSTREAM_IDENTITY:?falta UPSTREAM_IDENTITY}"
: "${UPSTREAM_CATALOG:?falta UPSTREAM_CATALOG}"
: "${UPSTREAM_RESERVATIONS:?falta UPSTREAM_RESERVATIONS}"
: "${UPSTREAM_INTEGRATION:?falta UPSTREAM_INTEGRATION}"
: "${SERVICE_API_KEY:?falta SERVICE_API_KEY}"
: "${GATEWAY_SHARED_SECRET:?falta GATEWAY_SHARED_SECRET (D-01: los servicios rechazan lo que no lo trae)}"
# '|' como separador: las URLs llevan '/'. La API key y el secreto del gateway no deben contener '|' ni '&'.
sed -e "s|__UPSTREAM_IDENTITY__|${UPSTREAM_IDENTITY}|g" \
    -e "s|__UPSTREAM_CATALOG__|${UPSTREAM_CATALOG}|g" \
    -e "s|__UPSTREAM_RESERVATIONS__|${UPSTREAM_RESERVATIONS}|g" \
    -e "s|__UPSTREAM_INTEGRATION__|${UPSTREAM_INTEGRATION}|g" \
    -e "s|__SERVICE_API_KEY__|${SERVICE_API_KEY}|g" \
    -e "s|__GATEWAY_SHARED_SECRET__|${GATEWAY_SHARED_SECRET}|g" \
    /etc/kong/kong.tmpl.yml > /tmp/kong.yml
exec /docker-entrypoint.sh kong docker-start
