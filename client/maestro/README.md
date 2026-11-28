# Maestro E2E flows

Run with the app installed on an Android emulator (API base `http://10.0.2.2:8080`)
or web (`http://localhost:8080`). Dynamic values are passed as inputs, e.g.:

```sh
maestro test -e PHONE=+254700000001 -e CODE=024771 -e CODE2=TP-XXXXXXXX maestro/login.yaml
maestro test -e CODE2=TP-XXXXXXXX maestro/public-track.yaml
```

OTP codes are issued by `POST /v1/auth/otp` and logged by the server in dev mode
(`TRACPARC_DEV_AUTH=true`); read the code from the server log and pass it as `CODE`.
The public track flow needs no auth (it is the SMS deep-link target).
