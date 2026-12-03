package com.whereapp.cliente;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.Settings;
import android.widget.Toast;

/**
 * Vuelve a pedir el permiso de ubicación cuando la persona lo negó antes.
 * La abre la página con el enlace whereapp://permiso-ubicacion (botón «Activar mi ubicación»).
 * Si Android ya no deja preguntar (lo negó dos veces), abre los Ajustes de Whereapp para activarlo a mano.
 * Es invisible: al terminar se cierra y la persona vuelve a la app.
 */
public class PermisoUbicacion extends Activity {
    private static final int PEDIR = 51;
    private long pedidoEn = 0;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        if (Build.VERSION.SDK_INT < 23 || tienePermiso()) {
            finish();
            return;
        }
        pedidoEn = SystemClock.elapsedRealtime();
        requestPermissions(new String[] { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }, PEDIR);
    }

    private boolean tienePermiso() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int codigo, String[] permisos, int[] resultados) {
        super.onRequestPermissionsResult(codigo, permisos, resultados);
        if (codigo != PEDIR) return;
        // Si la respuesta llegó al instante, Android no mostró la ventana: el permiso quedó negado para siempre.
        boolean sinVentana = SystemClock.elapsedRealtime() - pedidoEn < 400;
        if (!tienePermiso() && sinVentana && !shouldShowRequestPermissionRationale(Manifest.permission.ACCESS_FINE_LOCATION)) {
            abrirAjustes();
        }
        finish();
    }

    private void abrirAjustes() {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
            Toast.makeText(this, "Toca Permisos → Ubicación → Permitir, y vuelve a Whereapp", Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "Activa la ubicación de Whereapp en Ajustes → Aplicaciones", Toast.LENGTH_LONG).show();
        }
    }
}
