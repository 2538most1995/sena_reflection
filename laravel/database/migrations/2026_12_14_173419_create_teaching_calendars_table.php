<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('teaching_calendars', function (Blueprint $table) {
            $table->string('year', 4);
            $table->string('semester', 1);
            $table->string('level', 1);
            $table->primary(['year', 'semester', 'level']);
            $table->json('entries');
            $table->unsignedInteger('version');
            $table->string('published_by');
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('teaching_calendars');
    }
};
