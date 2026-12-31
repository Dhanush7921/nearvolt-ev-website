package com.nearvolt.ev.catalogue

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.InputStream

/**
 * Loads a vehicle picture only when its card is on screen, decoded no larger than it is shown and kept in a small memory cache.
 * No catalogue vehicle has a licensed picture yet, so today every card uses the labelled illustration.
 */
object VehicleThumbs {
    private val cache = object : LruCache<String, Bitmap>(6 * 1024) { override fun sizeOf(key: String, value: Bitmap) = value.byteCount / 1024 }

    fun sampleSize(width: Int, height: Int, maxPx: Int): Int { var s = 1; while (maxOf(width, height) / (s * 2) >= maxPx) s *= 2; return s }

    fun decode(maxPx: Int, open: () -> InputStream): Bitmap? = runCatching {
        val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open().use { BitmapFactory.decodeStream(it, null, o) }
        val opts = BitmapFactory.Options().apply { inSampleSize = sampleSize(o.outWidth, o.outHeight, maxPx) }
        open().use { BitmapFactory.decodeStream(it, null, opts) }
    }.getOrNull()

    suspend fun load(ctx: Context, name: String, maxPx: Int): Bitmap? {
        val key = "$name@$maxPx"
        return cache.get(key) ?: withContext(Dispatchers.IO) { decode(maxPx) { ctx.assets.open("catalogue/images/$name") } }?.also { cache.put(key, it) }
    }
}
