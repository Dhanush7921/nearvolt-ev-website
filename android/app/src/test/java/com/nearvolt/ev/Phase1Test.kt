package com.nearvolt.ev

import com.nearvolt.ev.catalogue.*
import com.nearvolt.ev.data.api.*
import com.nearvolt.ev.location.Fix
import com.nearvolt.ev.ui.screens.*
import org.junit.Assert.*
import org.junit.Test
import java.io.File

class Phase1Test {
    private val cat = CatalogueRepo.parse(File("src/main/assets/catalogue/vehicles.json").readText())
    private val areas = listOf(ServiceArea("vizag", "Visakhapatnam", LatLng(17.7, 83.3), 25.0))

    // ---------- catalogue ----------
    @Test fun modelIdsAreNormalizedAndOnePerModel() {
        val ids = cat.vehicles.map { it.modelId }.toSet()
        assertEquals(cat.vehicles.map { it.brand to it.model }.toSet().size, ids.size)
        assertTrue(ids.all { Regex("[a-z0-9]+(-[a-z0-9]+)*").matches(it) })
        assertEquals("tata-nexon-dot-ev", cat.vehicles.first { it.model == "Nexon.ev" }.modelId)
        assertNotEquals(cat.vehicles.first { it.model == "Nexon EV" }.modelId, cat.vehicles.first { it.model == "Nexon.ev" }.modelId)
    }
    @Test fun groupingKeepsEveryVariantOnce() {
        val g = CatalogueModel.group(cat.vehicles)
        assertEquals(cat.vehicles.map { it.id }.sorted(), g.flatMap { m -> m.variants.map { it.id } }.sorted())
        val tiago = g.first { it.lead.model == "Tiago.ev" }; assertEquals(4, tiago.variants.size); assertEquals("19.2–24", tiago.span { it.batteryKwh })
        assertNull(g.first { it.lead.model == "e2o" }.span { it.batteryKwh })              // not published stays unknown
    }
    @Test fun missingFiguresAreNeverFilledIn() { assertTrue(cat.vehicles.all { it.motorKw == null && it.thumbnail == null }) }
    @Test fun categoriesDefaultToCarAndMapToGarageTypes() {
        assertTrue(cat.vehicles.all { it.kind == VehicleCategory.CAR })
        assertTrue(CatalogueSearch.apply(cat.vehicles, CatalogueFilter(category = VehicleCategory.SCOOTER)).isEmpty())
        assertEquals(62, CatalogueSearch.apply(cat.vehicles, CatalogueFilter(category = VehicleCategory.CAR)).size)
        assertTrue(VehicleCategory.entries.all { it.vehicleType in VehicleTypes.ALL })
        val s = CatalogueRepo.parse("""{"meta":{},"vehicles":[{"id":"X-1","brand":"B","model":"M","category":"scooter","motorKw":4.0}]}""").vehicles.single()
        assertEquals(VehicleCategory.SCOOTER, s.kind); assertEquals(4.0, s.motorKw!!, 0.0)
    }
    @Test fun picturesAreDecodedNearTheirShownSize() {
        assertEquals(1, VehicleThumbs.sampleSize(200, 100, 256)); assertEquals(4, VehicleThumbs.sampleSize(4000, 2000, 1000)); assertEquals(8, VehicleThumbs.sampleSize(4000, 2000, 256))
    }

    // ---------- areas ----------
    @Test fun onlyServerAreasAreLive() {
        assertEquals(listOf("vizag"), AreaDirectory.live(areas, "visa").map { it.id }); assertTrue(AreaDirectory.live(areas, "Hyderabad").isEmpty()); assertTrue(AreaDirectory.live(emptyList(), "").isEmpty())
        assertTrue(AreaDirectory.planned.isEmpty())                                         // nothing announced, nothing invented
        val p = listOf(PlannedArea("x", "Test Town"), PlannedArea("vizag", "Visakhapatnam"))
        assertEquals(listOf("x"), AreaDirectory.planned(areas, "", p).map { it.id })        // an area that opened is no longer "coming soon"
    }
    @Test fun browsedAreaIsNotTheDriversPosition() {
        assertTrue(Fix(areas[0].center, 0f, true, "Visakhapatnam", browseRadiusKm = 25.0).browseOnly); assertFalse(Fix(areas[0].center, 0f, false, "GPS").browseOnly)
    }

    // ---------- request timeline ----------
    private fun req(status: String, vararg done: String) = ChargeRequest("r", status, "customer", "h", createdAt = "t0", history = done.map { HistoryEvent(null, it, "x", "t-$it") })
    @Test fun timelineShowsPastCurrentAndNextSteps() {
        val s = RequestStep.of(req("ARRIVED", "REQUESTED", "ACCEPTED", "ARRIVED"))
        assertEquals(listOf("REQUESTED", "ACCEPTED", "ARRIVED", "CHARGING", "COMPLETED"), s.map { it.status })
        assertEquals(listOf(RequestStep.State.Done, RequestStep.State.Done, RequestStep.State.Current, RequestStep.State.Upcoming, RequestStep.State.Upcoming), s.map { it.state })
        assertNull(s[3].at); assertEquals("t-ACCEPTED", s[1].at)
        assertTrue(RequestStep.of(req("COMPLETED")).all { it.state == RequestStep.State.Done })
    }
    @Test fun timelineOfAStoppedRequestListsOnlyWhatHappened() {
        assertEquals(listOf("REQUESTED", "ACCEPTED", "CANCELLED"), RequestStep.of(req("CANCELLED", "REQUESTED", "ACCEPTED", "CANCELLED")).map { it.status })
        assertEquals(RequestStep.State.Stopped, RequestStep.of(req("EXPIRED")).last().state)
    }
}
