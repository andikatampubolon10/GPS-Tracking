CREATE TYPE "public"."geofence_event_type" AS ENUM('enter', 'exit');--> statement-breakpoint
CREATE TABLE "geofence_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"courier_id" uuid NOT NULL,
	"geofence_id" uuid NOT NULL,
	"geofence_name" text NOT NULL,
	"type" "geofence_event_type" NOT NULL,
	"lat" real NOT NULL,
	"lng" real NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "geofences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"area" geometry(Polygon, 4326) NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "geofence_events" ADD CONSTRAINT "geofence_events_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "geofences" ADD CONSTRAINT "geofences_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "geofence_events_courier_idx" ON "geofence_events" USING btree ("courier_id","occurred_at" DESC);--> statement-breakpoint
CREATE INDEX "geofence_events_geofence_idx" ON "geofence_events" USING btree ("geofence_id","occurred_at" DESC);--> statement-breakpoint
CREATE INDEX "geofences_area_gist" ON "geofences" USING gist ("area");