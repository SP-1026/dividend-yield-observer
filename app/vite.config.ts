import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [inspectAttr(), react()],
  server: {
    host: '127.0.0.1',
    port: 7100,
    proxy: {
      '/csi-checkpoint': {
        target: 'https://www.csindex.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/csi-checkpoint/,
          '/csindex-home/data-service/indexValuation',
        ),
      },
      '/csi-official': {
        target: 'https://oss-ch.csindex.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/csi-official/,
          '/static/html/csindex/public/uploads/file/autofile/indicator',
        ),
      },
      '/csi-weights': {
        target: 'https://oss-ch.csindex.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/csi-weights/,
          '/static/html/csindex/public/uploads/file/autofile/closeweight',
        ),
      },
      '/csi-index-perf': {
        target: 'https://www.csindex.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/csi-index-perf/,
          '/csindex-home/perf/index-perf',
        ),
      },
      '/efunds-dividend': {
        target: 'https://cdn.efunds.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/efunds-dividend/,
          '/etf-net/index_dividend_ratio',
        ),
      },
      '/efunds-price': {
        target: 'https://cdn.efunds.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/efunds-price/,
          '/etf-net/index_eod_price',
        ),
      },
      '/csi-industry-search': {
        target: 'https://www.csindex.com.cn',
        changeOrigin: true,
        rewrite: (requestPath) => requestPath.replace(
          /^\/csi-industry-search/,
          '/csindex-home/indexInfo/security-industry-search',
        ),
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
