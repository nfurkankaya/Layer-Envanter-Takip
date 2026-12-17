package com.layer.envanter;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LiveUpdateSmokeTest {
    private String evaluate(ActivityScenario<MainActivity> scenario, String js) throws Exception {
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, value -> {
            result.set(value); latch.countDown();
        }));
        assertTrue("WebView callback timed out", latch.await(10, TimeUnit.SECONDS));
        return result.get();
    }
    private void awaitTrue(ActivityScenario<MainActivity> scenario, String condition, int seconds) throws Exception {
        long end = System.currentTimeMillis() + seconds * 1000L;
        while (System.currentTimeMillis() < end) {
            if ("true".equals(evaluate(scenario, "Boolean(" + condition + ")"))) return;
            Thread.sleep(500);
        }
        fail("Timed out: " + condition + " error=" + evaluate(scenario,"window.__otaError || null"));
    }
    @Test public void downloadsAndActivatesPublishedBundleWithoutLosingLocalStorage() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            awaitTrue(scenario, "window.LayerSync && window.Capacitor?.Plugins?.CapacitorUpdater && window.layerHasUnsyncedChanges", 30);
            evaluate(scenario, "localStorage.setItem('layer-ota-test','preserved');"
                + "(async()=>{try{const r=await fetch('https://nfurkankaya.github.io/Layer-Envanter-Takip/updates/latest.json');"
                + "const m=await r.json();const p=window.Capacitor.Plugins.CapacitorUpdater;"
                + "const b=await p.download({url:m.url,version:m.version,checksum:m.checksum});"
                + "await p.set({id:b.id});}catch(e){window.__otaError=String(e);}})();");
            Thread.sleep(3000);
            long end = System.currentTimeMillis() + 120000;
            boolean active = false;
            while (System.currentTimeMillis() < end) {
                evaluate(scenario, "if(window.Capacitor?.Plugins?.CapacitorUpdater)window.Capacitor.Plugins.CapacitorUpdater.current().then(v=>window.__otaCurrent=v);");
                if ("true".equals(evaluate(scenario,"Boolean(window.__otaCurrent && window.__otaCurrent.bundle.id !== 'builtin' && window.LayerSync && localStorage.getItem('layer-ota-test') === 'preserved')"))) { active=true;break; }
                Thread.sleep(1000);
            }
            assertTrue("Bundle did not activate: " + evaluate(scenario,"window.__otaError || null"), active);
            // Survive the native readiness deadline: an unacknowledged bundle would roll back.
            Thread.sleep(35000);
            evaluate(scenario,"window.Capacitor.Plugins.CapacitorUpdater.current().then(v=>window.__otaCurrent=v);");
            Thread.sleep(1000);
            assertEquals("true",evaluate(scenario,"Boolean(window.__otaCurrent.bundle.id !== 'builtin' && localStorage.getItem('layer-ota-test') === 'preserved')"));
        }
    }
}
