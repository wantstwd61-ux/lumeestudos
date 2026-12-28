#!/bin/sh
set -eu
cp node_modules/dompurify/dist/purify.min.js ui/
cp node_modules/mammoth/mammoth.browser.min.js ui/
cp node_modules/pdfjs-dist/build/pdf*.min.mjs ui/
cp node_modules/xlsx/dist/xlsx.full.min.js ui/
