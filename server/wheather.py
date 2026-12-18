import contextlib
import sys
from typing import Any

import httpx
import uvicorn
from mcp.server.mcpserver import MCPServer
from starlette.applications import Starlette
from starlette.middleware.cors import CORSMiddleware
from starlette.routing import Mount

# Initialize MCP v2 server
mcp = MCPServer("weather")

# Constants (Note the 'api.' subdomain and contact info in User-Agent)
NWS_API_BASE = "https://api.weather.gov"
USER_AGENT = "weather-app/1.0 (your-email@example.com)"


async def make_nws_request(url: str) -> dict[str, Any] | None:
    """Make a request to the NWS API with proper error handling."""
    headers = {"User-Agent": USER_AGENT, "Accept": "application/geo+json"}
    async with httpx.AsyncClient(follow_redirects=True) as client:
        try:
            response = await client.get(url, headers=headers, timeout=30.0)
            response.raise_for_status()
            return response.json()
        except Exception as e:
            print(f"NWS API error: {e}", file=sys.stderr)
            return None


def format_alert(feature: dict) -> str:
    """Format an alert feature into a readable string."""
    props = feature["properties"]
    return (
        f"Event: {props.get('event', 'Unknown')}\n"
        f"Area: {props.get('areaDesc', 'Unknown')}\n"
        f"Severity: {props.get('severity', 'Unknown')}\n"
        f"Description: {props.get('description', 'No description available')}\n"
        f"Instructions: {props.get('instruction', 'No specific instructions provided')}"
    )


# ==========================================
# TOOLS (Model-invoked actions)
# ==========================================
@mcp.tool()
async def get_alerts(state: str) -> str:
    """Get weather alerts for a US state (e.g. CA, NY)."""
    url = f"{NWS_API_BASE}/alerts/active/area/{state.strip().upper()}"
    data = await make_nws_request(url)

    if not data or "features" not in data:
        return "Unable to fetch alerts or no alerts found."

    if not data["features"]:
        return f"No active alerts for {state.strip().upper()}."

    alerts = [format_alert(feature) for feature in data["features"]]
    return "\n---\n".join(alerts)


@mcp.tool()
async def get_forecast(latitude: float, longitude: float) -> str:
    """Get actual weather forecast for a US location using latitude and longitude."""
    points_url = f"{NWS_API_BASE}/points/{latitude},{longitude}"
    points_data = await make_nws_request(points_url)

    if not points_data or "properties" not in points_data:
        return "Unable to fetch forecast grid data for this location (US coordinates only)."

    forecast_url = points_data["properties"].get("forecast")
    if not forecast_url:
        return "Forecast URL not available for these coordinates."

    forecast_data = await make_nws_request(forecast_url)
    if not forecast_data or "properties" not in forecast_data:
        return "Unable to fetch detailed forecast."

    periods = forecast_data["properties"].get("periods", [])
    forecasts = []
    for period in periods[:5]:  # Next 5 forecast periods
        forecasts.append(
            f"{period['name']}:\n"
            f"Temperature: {period['temperature']}°{period['temperatureUnit']}\n"
            f"Wind: {period['windSpeed']} {period['windDirection']}\n"
            f"Forecast: {period['detailedForecast']}"
        )

    return "\n---\n".join(forecasts)


# ==========================================
# RESOURCES (Read-only context via URI)
# ==========================================
@mcp.resource("weather://api-info")
def get_api_info() -> str:
    """Static metadata describing the National Weather Service data source."""
    return (
        "Data Source: National Weather Service (api.weather.gov)\n"
        "Format: GeoJSON\n"
        "Coverage: United States states and territories (2-letter postal codes)."
    )


@mcp.resource("weather://alerts/{state}")
async def get_state_alerts_resource(state: str) -> str:
    """Dynamic resource template exposing active alerts for a state URI."""
    return await get_alerts(state)


# ==========================================
# PROMPTS (User-invoked slash templates)
# ==========================================
@mcp.prompt()
def state_safety_briefing(state: str) -> str:
    """Generate a structured weather safety briefing for a US state."""
    return (
        f"Check the active weather alerts for {state.upper()} using the available tools. "
        "Summarize the highest-severity events, list affected areas, and highlight "
        "urgent safety instructions for residents."
    )


# ==========================================
# HTTP + SSE SERVER SETUP
# ==========================================
streamable_app = mcp.streamable_http_app()
sse_app = mcp.sse_app()


@contextlib.asynccontextmanager
async def lifespan(app: Starlette):
    async with mcp.session_manager.run():
        yield


app = Starlette(
    routes=[
        Mount("/", app=streamable_app),
        Mount("/", app=sse_app),
    ],
    lifespan=lifespan,
)

# Enable CORS so React can read Mcp-Session-Id and responses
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
