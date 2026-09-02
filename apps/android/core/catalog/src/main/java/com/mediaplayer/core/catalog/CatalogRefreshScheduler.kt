package com.mediaplayer.core.catalog

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters

/**
 * Schedules durable refresh work only for sources whose worker can recover
 * credentials safely. Personal memory-only credentials must never be put in WorkManager Data.
 */
object CatalogRefreshScheduler {
  fun enqueue(context: Context, scope: String) {
    val request = OneTimeWorkRequestBuilder<CatalogRefreshWorker>()
      .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
      .addTag("catalog-refresh")
      .build()
    WorkManager.getInstance(context).enqueueUniqueWork("catalog-refresh-$scope", ExistingWorkPolicy.KEEP, request)
  }
}

class CatalogRefreshWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  override suspend fun doWork(): Result {
    // The managed-session credential resolver will be connected in the next slice.
    // Until then, never serialize personal IPTV credentials into WorkManager's database.
    return Result.success()
  }
}
