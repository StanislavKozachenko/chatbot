# Hides cookies and tokens in Playwright output (see .github/workflows/test.yml).
# In GitHub annotations "%" is written as %25 and a line break as %0A.
s/(cookie: )([^%\x1b]|%25)*/\1[hidden]/gI
s/(authorization: )([^%\x1b]|%25)*/\1[hidden]/gI
s/base64-[A-Za-z0-9_-]+/[hidden]/g
s/eyJ[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*/[hidden]/g
