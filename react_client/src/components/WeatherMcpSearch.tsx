import { useEffect, useState } from 'react';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

interface SchemaProperty {
  type?: string;
  description?: string;
  title?: string;
}

interface McpTool {
  name: string;
  description?: string;
  inputSchema?: {
    properties?: Record<string, SchemaProperty>;
    required?: string[];
  };
}

interface McpResource {
  uri: string;
  name: string;
  description?: string;
}

const DEFAULT_VALUES: Record<string, string> = {
  state: 'CA',
  latitude: '37.7749',
  longitude: '-122.4194',
};

export function WeatherMcpSearch() {
  const [mode, setMode] = useState<'tools' | 'resources'>('tools');
  const [tools, setTools] = useState<McpTool[]>([]);
  const [resources, setResources] = useState<McpResource[]>([]);
  const [selectedTool, setSelectedTool] = useState<string>('');
  const [formValues, setFormValues] = useState<Record<string, string>>({ state: 'CA' });
  const [resourceUri, setResourceUri] = useState<string>('weather://alerts/CA');
  const [result, setResult] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const createClient = async () => {
    const transport = new StreamableHTTPClientTransport(
      new URL('/mcp', window.location.origin)
    );
    const client = new Client({ name: 'react-weather-client', version: '1.0.0' });
    await client.connect(transport);
    return { client, transport };
  };

  // 1. Discover available tools and resources from your MCP server on mount
  useEffect(() => {
    const fetchCapabilities = async () => {
      let connection: { client: Client; transport: StreamableHTTPClientTransport } | null = null;
      try {
        connection = await createClient();
        const [{ tools: serverTools }, { resources: serverResources }] = await Promise.all([
          connection.client.listTools(),
          connection.client.listResources().catch(() => ({ resources: [] })),
        ]);

        const typedTools = serverTools as McpTool[];
        setTools(typedTools);
        setResources(serverResources as McpResource[]);

        if (typedTools.length > 0) {
          initializeToolForm(typedTools[0]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load capabilities from MCP server');
      } finally {
        if (connection) {
          await connection.transport.terminateSession?.().catch(() => {});
          await connection.client.close().catch(() => {});
        }
      }
    };

    fetchCapabilities();
  }, []);

  const initializeToolForm = (tool: McpTool) => {
    setSelectedTool(tool.name);
    const props = tool.inputSchema?.properties || {};
    const initialValues: Record<string, string> = {};
    for (const key of Object.keys(props)) {
      initialValues[key] = DEFAULT_VALUES[key] ?? '';
    }
    setFormValues(initialValues);
    setResult('');
    setError(null);
  };

  const handleToolChange = (toolName: string) => {
    const tool = tools.find((t) => t.name === toolName);
    if (tool) initializeToolForm(tool);
  };

  const handleInputChange = (key: string, value: string) => {
    setFormValues((prev) => ({ ...prev, [key]: value }));
  };

  // 2. Execute selected tool or read selected resource
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult('');

    let connection: { client: Client; transport: StreamableHTTPClientTransport } | null = null;

    try {
      connection = await createClient();

      if (mode === 'tools') {
        const activeTool = tools.find((t) => t.name === selectedTool);
        if (!activeTool) return;

        const props = activeTool.inputSchema?.properties || {};
        const parsedArgs: Record<string, unknown> = {};

        for (const [key, schema] of Object.entries(props)) {
          const rawVal = (formValues[key] ?? '').trim();
          if (schema.type === 'number' || schema.type === 'integer') {
            const num = Number(rawVal);
            if (Number.isNaN(num) || rawVal === '') {
              throw new Error(`Parameter "${key}" must be a valid number.`);
            }
            parsedArgs[key] = num;
          } else {
            parsedArgs[key] = rawVal;
          }
        }

        const response = await connection.client.callTool({
          name: selectedTool,
          arguments: parsedArgs,
        });

        const content = Array.isArray(response.content) ? response.content : [];
        const textOutput = content
          .filter((item) => item.type === 'text')
          .map((item) => item.text)
          .join('\n');

        setResult(textOutput || 'No weather data returned.');
      } else {
        const response = await connection.client.readResource({
          uri: resourceUri.trim(),
        });

        const textOutput = response.contents
          .map((item) => ('text' in item ? item.text : JSON.stringify(item)))
          .join('\n');

        setResult(textOutput || 'No resource content returned.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to communicate with MCP server');
    } finally {
      if (connection) {
        await connection.transport.terminateSession?.().catch(() => {});
        await connection.client.close().catch(() => {});
      }
      setLoading(false);
    }
  };

  const activeTool = tools.find((t) => t.name === selectedTool);
  const activeProperties = Object.entries(activeTool?.inputSchema?.properties || {});
  return (
    <div className="max-w-2xl mx-auto mt-10 p-6 bg-white rounded-xl shadow-md border border-slate-200">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xl font-bold text-slate-800">NWS Weather MCP Client</h2>
        <div className="flex rounded-lg border border-slate-200 overflow-hidden text-sm">
          <button
            type="button"
            onClick={() => {
              setMode('tools');
              setResult('');
              setError(null);
            }}
            className={`px-3 py-1.5 font-medium ${
              mode === 'tools'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tools
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('resources');
              setResult('');
              setError(null);
            }}
            className={`px-3 py-1.5 font-medium ${
              mode === 'resources'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
            }`}
          >
            Resources
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 mb-6">
        {mode === 'tools' ? (
          <>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">
                Select Tool
              </label>
              <select
                value={selectedTool}
                onChange={(e) => handleToolChange(e.target.value)}
                disabled={tools.length === 0}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 text-sm font-medium text-slate-700"
              >
                {tools.length === 0 && <option value="">Loading tools...</option>}
                {tools.map((tool) => (
                  <option key={tool.name} value={tool.name}>
                    {tool.name} {tool.description ? `— ${tool.description}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {activeProperties.map(([key, schema]) => (
                <div key={key} className={activeProperties.length === 1 ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {key} <span className="text-slate-400">({schema.type || 'string'})</span>
                  </label>
                  <input
                    type={schema.type === 'number' || schema.type === 'integer' ? 'number' : 'text'}
                    step="any"
                    value={formValues[key] ?? ''}
                    onChange={(e) => handleInputChange(key, e.target.value)}
                    placeholder={`Enter ${key}...`}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              ))}
            </div>
          </>
        ) : (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500 mb-1">
              Resource URI
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={resourceUri}
                onChange={(e) => setResourceUri(e.target.value)}
                placeholder="weather://alerts/CA or weather://api-info"
                className="flex-1 min-w-[220px] px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              {resources.map((res) => (
                <button
                  key={res.uri}
                  type="button"
                  onClick={() => setResourceUri(res.uri)}
                  className="px-2.5 py-1.5 text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-300"
                >
                  {res.uri}
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading || (mode === 'tools' && !selectedTool)}
          className="w-full sm:w-auto px-5 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition"
        >
          {loading ? 'Fetching...' : mode === 'tools' ? 'Run Tool' : 'Read Resource'}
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
