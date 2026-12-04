import django
from django.conf import settings
from django.contrib import admin
from django.db import connection
from django.db.migrations.recorder import MigrationRecorder
from django.http import HttpResponse, JsonResponse
from django.urls import include, path, re_path
from django.utils import timezone

from medications.views import DueDosesView
from reminders.views import AllRemindersView


def health_check(request):
    """Simple endpoint to verify Django backend is running and reachable from React."""
    return JsonResponse(
        {
            "status": "ok",
            "project": "PetPulse",
            "message": "Django backend is running and connected!",
        }
    )


def system_metrics(request):
    """
    Returns live application & database health metrics for monitoring and CI verification.
    """
    db_connected = False
    applied_migrations = 0
    try:
        connection.ensure_connection()
        db_connected = True
        recorder = MigrationRecorder(connection)
        applied_migrations = len(recorder.applied_migrations())
    except Exception:
        db_connected = False

    return JsonResponse(
        {
            "status": "healthy" if db_connected else "degraded",
            "timestamp": timezone.now().isoformat(),
            "django_version": django.get_version(),
            "database": {
                "connected": db_connected,
                "vendor": connection.vendor,
                "applied_migrations": applied_migrations,
            },
        }
    )


def serve_react_app(request):
    """
    Serves the compiled React SPA (frontend/dist/index.html) in unified production mode,
    or a helpful JSON hint if running in local API-only dev mode without a frontend build.
    """
    frontend_dist_dir = getattr(
        settings,
        "FRONTEND_DIST_DIR",
        settings.BASE_DIR.parent / "frontend" / "dist",
    )
    index_path = frontend_dist_dir / "index.html"
    if index_path.exists():
        return HttpResponse(index_path.read_text(encoding="utf-8"), content_type="text/html")
    return JsonResponse(
        {
            "status": "ok",
            "project": "PetPulse API",
            "message": "Frontend build not found at frontend/dist/index.html. Run 'npm run build --prefix frontend' or use http://localhost:5173 in local dev.",
        }
    )


#a list of urls that Django checks top to bottom, the first match wins.
urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check, name="api-health"),
    path("api/metrics/", system_metrics, name="api-metrics"),
    path("api/auth/", include("accounts.urls")),

    #using a url variable, Django caputre pet_id and hands it to the medications.
    path("api/pets/<int:pet_id>/medications/", include("medications.urls")),
    path("api/pets/<int:pet_id>/symptoms/", include("symptoms.urls")),
    path("api/pets/<int:pet_id>/reminders/", include("reminders.urls")),
    path("api/reminders/", AllRemindersView.as_view(), name="all-reminders"),
    path("api/medications/due-doses/", DueDosesView.as_view(), name="due-doses"),
    path("api/pets/<int:pet_id>/care/", include("care.urls")),
    path("api/pets/<int:pet_id>/medical-file/", include("medical_file.urls")),
    path("api/pets/<int:pet_id>/weights/", include("weights.urls")),
    path("api/pets/<int:pet_id>/access/", include("sharing.urls")),
    path("api/pets/<int:pet_id>/summary/", include("summary.urls")),
    path("api/pets/<int:pet_id>/visits/", include("visits.urls")),

    #anything starting with api/pets/ -> chop that part off and continue looking in pets/urls.py.
    path("api/pets/", include("pets.urls")),

    
    re_path(r"^(?!api/|admin/|static/|media/).*$", serve_react_app, name="spa-entry"),
]
