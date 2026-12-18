<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default Filesystem Disk
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default filesystem disk that should be used
    | by the framework. The "local" disk, as well as a variety of cloud
    | based disks are available to your application for file storage.
    |
    */

    'default' => env('FILESYSTEM_DISK', 'local'),

    /*
    |--------------------------------------------------------------------------
    | Filesystem Disks
    |--------------------------------------------------------------------------
    |
    | Below you may configure as many filesystem disks as necessary, and you
    | may even configure multiple disks for the same driver. Examples for
    | most supported storage drivers are configured here for reference.
    |
    | Supported drivers: "local", "ftp", "sftp", "s3"
    |
    */

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => false, // tidak ada rute publik /storage/{path}; berkas hanya lewat controller yang memeriksa login
            'throw' => false,
            'report' => false,
        ],

        // Berkas asli unggahan ACMT/AP2T (privat, tidak bisa diakses lewat URL).
        'unggahan' => [
            'driver' => 'local',
            'root' => storage_path('app/private/unggahan'),
            'serve' => false,
            'throw' => true,
            'report' => false,
        ],

        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            'url' => rtrim(env('APP_URL', 'http://localhost'), '/').'/storage',
            'visibility' => 'public',
            'throw' => false,
            'report' => false,
        ],

        's3' => [
            'driver' => 's3',
            // Vercel memperlakukan AWS_ACCESS_KEY_ID dkk. secara khusus, jadi di sana pakai SUPABASE_S3_*.
            'key' => env('SUPABASE_S3_KEY') ?: env('AWS_ACCESS_KEY_ID'),
            'secret' => env('SUPABASE_S3_SECRET') ?: env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('SUPABASE_S3_REGION') ?: env('AWS_DEFAULT_REGION'),
            'bucket' => env('AWS_BUCKET'),
            'url' => env('AWS_URL'),
            'endpoint' => env('AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => false,
            // Catat galat penyimpanan ke log (mis. kredensial AWS_* salah di Vercel) walau tidak dilempar.
            'report' => true,
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Symbolic Links
    |--------------------------------------------------------------------------
    |
    | Here you may configure the symbolic links that will be created when the
    | `storage:link` Artisan command is executed. The array keys should be
    | the locations of the links and the values should be their targets.
    |
    */

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
