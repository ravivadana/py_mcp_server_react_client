# Python MCP Server (v2) & React TypeScript Client

A full-stack implementation of the **Model Context Protocol (MCP)** connecting a **Python MCP v2 Server** (Streamable HTTP transport) to a **React + TypeScript + Vite + Tailwind CSS** web client.

## Project Structure

```text
py_mcp_server_react_client/
├── .venv/                           # Python virtual environment (managed by uv)
├── react_client/                    # React + TypeScript + Vite Web Application
│   ├── node_modules/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   │   └── WeatherMcpSearch.tsx # MCP search box & tool-calling UI
│   │   └── App.tsx
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── tsconfig.app.json
│   ├── tsconfig.node.json
│   └── vite.config.ts               # Vite dev server & /mcp proxy configuration
├── server/
│   └── wheather.py                  # Python MCP v2 Server (Streamable HTTP)
├── src/                             # Python package source files
├── .gitignore
├── .python-version
├── package.json
├── pyproject.toml                   # Python dependencies (managed by uv)
└── README.md
```

---

## Prerequisites

- **Python 3.10+** with [`uv`](https://astral.sh "uv documentation") installed
- **Node.js 18+** with `npm`

---

## 1. Python MCP Server Setup & Implementation

### Install Dependencies
From the root folder (`py_mcp_server_react_client`), install the MCP v2 SDK and ASGI server packages using `uv`:

```powershell
uv add "mcp[cli]>=2" uvicorn starlette httpx
```

### Server Implementation (`server/wheather.py`)
The Python server uses `MCPServer` (MCP SDK v2) and exposes weather tools over Streamable HTTP on port `8000`:

```python
import uvicorn
from mcp.server.mcpserver import MCPServer
from starlette.middleware.cors import CORSMiddleware

# Initialize MCP v2 server
mcp = MCPServer("WeatherMcpServer")

@mcp.tool()
def get_weather_summary(city: str) -> str:
    """Get a weather summary for a given city."""
    return f"Clear skies and 26°C in {city}."

# Extract Starlette ASGI app for Streamable HTTP
app = mcp.streamable_http_app()

# Enable CORS and expose Mcp-Session-Id for browser clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Mcp-Session-Id"],
)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
```

---

## 2. React TypeScript Client Setup & Implementation

### Install Dependencies
Inside `react_client`, install the official MCP TypeScript SDK:

```powershell
cd react_client
npm install @modelcontextprotocol/sdk
```

### Vite Proxy Configuration (`react_client/vite.config.ts`)
Configure Vite to forward `/mcp` requests to the Python server (`http://127.0.0.1:8000`) during local development:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/mcp': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
});
```

### MCP Search Component (`react_client/src/components/WeatherMcpSearch.tsx`)
Create `WeatherMcpSearch.tsx` inside `react_client/src/components/` to connect to the MCP server via `StreamableHTTPClientTransport` and invoke the weather tool:

```tsx
import { useState, FormEvent } from 'react';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export function WeatherMcpSearch() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const mcpUrl = new URL('/mcp', window.location.origin);
      const transport = new StreamableHTTPClientTransport(mcpUrl);
      const client = new Client({
        name: 'react-weather-client',
        version: '1.0.0',
      });

      await client.connect(transport);

      const response = await client.callTool({
        name: 'get_weather_summary',
        arguments: { city: query },
      });

      const content = Array.isArray(response.content)
        ? response.content
            .map((item) => ('text' in item ? item.text : JSON.stringify(item)))
            .join('\n')
        : JSON.stringify(response, null, 2);

      setResult(content);
      await client.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach MCP server');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto p-6">
      <h1 className="text-2xl font-bold mb-4">Weather MCP Search</h1>

      <form onSubmit={handleSearch} className="flex gap-2 mb-4">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter city name (e.g., Visakhapatnam)..."
          className="flex-1 px-4 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>
      </form>

      {error && (
        <div className="p-4 mb-4 text-red-700 bg-red-100 rounded-lg">
          {error}
        </div>
      )}

      {result && (
        <div className="p-4 bg-slate-100 rounded-lg">
          <pre className="whitespace-pre-wrap text-sm text-slate-800">
            {result}
          </pre>
        </div>
      )}
    </div>
  );
}
```

### App Entry (`react_client/src/App.tsx`)
Render `WeatherMcpSearch` inside `react_client/src/App.tsx`:

```tsx
import { WeatherMcpSearch } from './components/WeatherMcpSearch';

export default function App() {
  return (
    <main className="min-h-screen bg-white py-10">
      <WeatherMcpSearch />
    </main>
  );
}
```

---

## 3. Running the Application (Two Terminals)

Open two separate PowerShell terminals to run the Python MCP server and the React Vite client simultaneously.

### Terminal 1: Start the Python MCP Server
From the root directory (`py_mcp_server_react_client`):

```powershell
cd D:\ravi\ai\MCP\py_mcp_server_react_client
uv run .\server\wheather.py
```

The MCP server starts on:
`http://127.0.0`

### Terminal 2: Start the React Vite Client
Navigate into `react_client` and start the Vite development server:

```powershell
cd D:\ravi\ai\MCP\py_mcp_server_react_client\react_client
npm run dev
```

Open your browser to the local URL printed by Vite:
`http://localhost:5173/`

---

## Troubleshooting

- **Browser cannot connect to `/mcp`:** Ensure Terminal 1 (`uv run .\server\wheather.py`) is running before submitting a search in `http://localhost:5173/`.
- **`Mcp-Session-Id` blocked in browser:** Verify `expose_headers=["Mcp-Session-Id"]` is present in `server/wheather.py` if connecting directly without the Vite proxy.
- **Wrong directory when running `npm run dev`:** Make sure Terminal 2 is inside `py_mcp_server_react_client\react_client` before running `npm run dev`.
