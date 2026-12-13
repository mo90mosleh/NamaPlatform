FROM denoland/deno:2.9.6
WORKDIR /app/nama-commercial-accounts
RUN install -d -m 755 /app/nama-accounts
COPY --chmod=644 presentation/supabase/functions/nama-accounts/policy.ts /app/nama-accounts/policy.ts
COPY --chmod=644 presentation/supabase/functions/nama-commercial-accounts/deno.json presentation/supabase/functions/nama-commercial-accounts/deno.lock presentation/supabase/functions/nama-commercial-accounts/index.ts ./
RUN --mount=type=secret,id=build-ca DENO_CERT=/run/secrets/build-ca deno cache --frozen index.ts && chown -R deno:deno "$DENO_DIR"
COPY --chmod=644 deployment/self-hosted/create-admin.mjs /app/create-admin.mjs
USER deno
ENTRYPOINT ["deno","run","--cached-only","--frozen","--allow-env=SUPABASE_URL,SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY,NAMA_APP_URL","--allow-net=0.0.0.0:8000,gateway:8081","index.ts"]
