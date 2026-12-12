CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "datapoints" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"stream_id" uuid NOT NULL,
	"device_id" text DEFAULT '' NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL,
	"samples" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "firmware_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"firmware_id" uuid NOT NULL,
	"filename" text NOT NULL,
	"offset" integer DEFAULT 0 NOT NULL,
	"size" integer NOT NULL,
	"sha256" text NOT NULL,
	"data" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "firmwares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"version" text NOT NULL,
	"chip" text NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"flash_baud" integer DEFAULT 921600 NOT NULL,
	"monitor_baud" integer DEFAULT 115200 NOT NULL,
	"erase_all" boolean DEFAULT false NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"test_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "flash_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"firmware_id" uuid,
	"firmware_label" text DEFAULT '' NOT NULL,
	"mac" text DEFAULT '' NOT NULL,
	"chip" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"test_results" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"captured" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"log" text DEFAULT '' NOT NULL,
	"operator" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "latest_values" (
	"stream_id" uuid NOT NULL,
	"device_id" text DEFAULT '' NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "latest_values_stream_id_device_id_pk" PRIMARY KEY("stream_id","device_id")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#2563eb' NOT NULL,
	"dashboard" jsonb DEFAULT '{"widgets":[],"layout":[]}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "raw_points" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"stream_id" uuid NOT NULL,
	"device_id" text DEFAULT '' NOT NULL,
	"ts" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "streams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"source" text NOT NULL,
	"path" text DEFAULT '' NOT NULL,
	"topic" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"strict" boolean DEFAULT false NOT NULL,
	"device_id_key" text DEFAULT 'deviceId' NOT NULL,
	"require_key" boolean DEFAULT true NOT NULL,
	"allow_read" boolean DEFAULT true NOT NULL,
	"storage" jsonb DEFAULT '{"mode":"all","intervalSec":300,"retentionDays":90}'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"aggregated_until" timestamp with time zone,
	"message_count" integer DEFAULT 0 NOT NULL,
	"last_message_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "datapoints" ADD CONSTRAINT "datapoints_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "firmware_files" ADD CONSTRAINT "firmware_files_firmware_id_firmwares_id_fk" FOREIGN KEY ("firmware_id") REFERENCES "public"."firmwares"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "firmwares" ADD CONSTRAINT "firmwares_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flash_logs" ADD CONSTRAINT "flash_logs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "flash_logs" ADD CONSTRAINT "flash_logs_firmware_id_firmwares_id_fk" FOREIGN KEY ("firmware_id") REFERENCES "public"."firmwares"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "latest_values" ADD CONSTRAINT "latest_values_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "raw_points" ADD CONSTRAINT "raw_points_stream_id_streams_id_fk" FOREIGN KEY ("stream_id") REFERENCES "public"."streams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "streams" ADD CONSTRAINT "streams_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_hash_idx" ON "api_keys" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "datapoints_stream_ts_idx" ON "datapoints" USING btree ("stream_id","ts");--> statement-breakpoint
CREATE INDEX "datapoints_stream_dev_ts_idx" ON "datapoints" USING btree ("stream_id","device_id","ts");--> statement-breakpoint
CREATE INDEX "firmware_files_fw_idx" ON "firmware_files" USING btree ("firmware_id");--> statement-breakpoint
CREATE INDEX "firmwares_project_idx" ON "firmwares" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "flash_logs_project_idx" ON "flash_logs" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "flash_logs_mac_idx" ON "flash_logs" USING btree ("mac");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_slug_idx" ON "projects" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "raw_points_stream_ts_idx" ON "raw_points" USING btree ("stream_id","ts");--> statement-breakpoint
CREATE INDEX "streams_project_idx" ON "streams" USING btree ("project_id");