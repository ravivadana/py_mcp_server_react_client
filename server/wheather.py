import uvicorn
from mcp.server.mcpserver import MCPServer
from starlette.middleware.cors import CORSMiddleware

# Renamed from FastMCP("DemoWebServer")
mcp = MCPServer("DemoWebServer")

@mcp.tool()
def get_weather_summary(city: str) -> str:
    """Get a quick weather summary for a given city."""
    return f"Clear skies and 26°C in {city}."

@mcp.tool()
def add_numbers(a: int, b: int) -> int:
    """Add two integers together."""
    return a + b

# Extract the Starlette ASGI app for Streamable HTTP
app = mcp.streamable_http_app()

# Add CORS middleware so the React browser client can read headers and responses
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
