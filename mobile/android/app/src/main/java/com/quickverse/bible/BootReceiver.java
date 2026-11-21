package com.quickverse.bible;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Ao ligar o aparelho: o botão flutuante da consulta volta, se estiver ligado em Ajustes */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) FloatingLookupService.sync(context);
    }
}
