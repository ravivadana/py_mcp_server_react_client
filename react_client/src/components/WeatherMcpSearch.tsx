import { useEffect, useState } from 'react';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: {
    properties?: Record<string, { type?: string; description?: string }>;
    required?: string[];
  };
}

export function WeatherMcpSearch() {
  const [tools, setTools] = useState<McpTool[]>([]);
  const [selectedTool, setSelectedTool] = useState<string>('');
  const [paramName, setParamName] = useState<string>('state');
  const [query, setQuery] = useState('CA');
  const [result, setResult] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1. Discover available tools from your MCP server on mount
  useEffect(() => {
    const fetchTools = async () => {
      const transport = new StreamableHTTPClientTransport(
        new URL('/mcp', window.location.origin)
      );
      const client = new Client({ name: 'react-weather-client', version: '1.0.0' });

      try {
        await client.connect(transport);
        const { tools: serverTools } = await client.listTools();
        setTools(serverTools as McpTool[]);

        if (serverTools.length > 0) {
          const firstTool = serverTools[0] as McpTool;
          setSelectedTool(firstTool.name);
          const firstParam = Object.keys(firstTool.inputSchema?.properties || {})[0];
          if (firstParam) setParamName(firstParam);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load tools from MCP server');
      } finally {
        await transport.terminateSession?.().catch(() => {});
        await client.close().catch(() => {});
      }
    };

    fetchTools();
  }, []);

  // Update the parameter key whenever the selected tool changes
  const handleToolChange = (toolName: string) => {
    setSelectedTool(toolName);
    const tool = tools.find((t) => t.name === toolName);
    const firstParam = Object.keys(tool?.inputSchema?.properties || {})[0];
    if (firstParam) setParamName(firstParam);
  };

  // 2. Call the selected tool with its matching parameter name
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || !selectedTool) return;

    setLoading(true);
    setError(null);
    setResult('');

    const transport = new StreamableHTTPClientTransport(
      new URL('/mcp', window.location.origin)
    );
    const client = new Client({ name: 'react-weather-client', version: '1.0.0' });

    try {
      await client.connect(transport);

      const response = await client.callTool({
        name: selectedTool,
        arguments: { [paramName]: query.trim() },
      });

      const content = Array.isArray(response.content) ? response.content : [];
      const textOutput = content
        .filter((item) => item.type === 'text')
        .map((item) => item.text)
        .join('\n');

      setResult(textOutput || 'No weather data returned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to call MCP tool');
    } finally {
      await transport.terminateSession?.().catch(() => {});
      await client.close().catch(() => {});
      setLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto mt-10 p-6 bg-white rounded-xl shadow-md border border-slate-200">
      <h2 className="text-xl font-bold text-slate-800 mb-4">MCP Weather Search</h2>

      <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3 mb-6">
        <select
          value={selectedTool}
          onChange={(e) => handleToolChange(e.target.value)}
          disabled={tools.length === 0}
          className="px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 text-sm font-medium text-slate-700"
        >
          {tools.length === 0 && <option value="">Loading tools...</option>}
          {tools.map((tool) => (
            <option key={tool.name} value={tool.name}>
              {tool.name}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Enter ${paramName}...`}
          className="flex-1 px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        <button
          type="submit"
          disabled={loading || !selectedTool}
          className="px-5 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition"
        >
          {loading ? 'Fetching...' : 'Search'}
        </button>
      </form>

      {error && (
        <div className="p-4 mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
          {error}
        </div>
      )}

      {result && (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
          <pre className="whitespace-pre-wrap text-sm text-slate-800 font-sans leading-relaxed">
            {result}
          </pre>
        </div>
      )}
    </div>
  );
}
