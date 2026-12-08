from django.contrib import admin

from .models import Notification, Quake, Replica


class ReplicaInline(admin.TabularInline):
    model = Replica
    extra = 0


class NotificationInline(admin.TabularInline):
    model = Notification
    extra = 0
    readonly_fields = ("channel", "event", "recipient", "sent_at", "error")


@admin.register(Quake)
class QuakeAdmin(admin.ModelAdmin):
    list_display = ("codigo", "station", "source", "started_at", "magnitude", "peak_z", "trigger_metric", "status", "ended_at")
    list_filter = ("status", "trigger_metric", "station", "source")
    date_hierarchy = "started_at"
    raw_id_fields = ("epicenter", "topics")
    readonly_fields = ("updated_at",)
    inlines = [ReplicaInline, NotificationInline]
    fieldsets = (
        (None, {"fields": ("station", "source", "status", "started_at", "ended_at", "last_anomalous_at")}),
        ("Medição", {"fields": ("magnitude", "peak_z", "trigger_metric", "volume_peak", "volume_baseline", "neg_rate_peak", "neg_rate_baseline")}),
        ("Epicentro e laudo", {"fields": ("epicenter", "topics", "participation", "report", "updated_at")}),
    )

    @admin.display(description="código", ordering="started_at")
    def codigo(self, obj):
        return obj.code


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("quake", "channel", "event", "recipient", "sent_at", "read")
    list_filter = ("channel", "event", "read")
    raw_id_fields = ("quake", "user")
