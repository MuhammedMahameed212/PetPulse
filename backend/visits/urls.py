from rest_framework.routers import SimpleRouter

from .views import VisitViewSet

router = SimpleRouter()
router.register("", VisitViewSet, basename="visits")

urlpatterns = router.urls
