using System;
using System.Linq;
using Simus;
using Simus.City;
using UnityEditor;
using UnityEngine;

// Builds the remaining event staging into the disposable local WebGL scene.
internal static class CityMasterplanV003EventStaging
{
    internal static void Apply(GameObject participantTemplate, RuntimeAnimatorController waiting,
        RuntimeAnimatorController interaction)
    {
        var objects = UnityEngine.Object.FindObjectsByType<Transform>(
            FindObjectsInactive.Include, FindObjectsSortMode.None);
        Transform Find(string name) => objects.Single(obj => obj.name == name);
        var staging = new GameObject("SIMUS local event staging").transform;
        Physics.SyncTransforms();
        Animator Citizen(string name, string character, Vector3 position, Vector3 faces, RuntimeAnimatorController controller)
        {
            var hits = Physics.RaycastAll(position + Vector3.up * 2f, Vector3.down, 4f,
                    Physics.DefaultRaycastLayers, QueryTriggerInteraction.Ignore)
                .Where(hit => hit.normal.y > .5f)
                .OrderBy(hit => Mathf.Abs(hit.point.y - position.y)).ToArray();
            if (hits.Length == 0) throw new InvalidOperationException("Missing ground for " + name);
            position.y = hits[0].point.y + .02f;
            var direction = faces - position;
            direction.y = 0;
            var actor = UnityEngine.Object.Instantiate(participantTemplate, position,
                Quaternion.LookRotation(direction), staging);
            actor.name = name;
            CitizenCharacterAppearance.Apply(actor, character);
            var animator = actor.GetComponentInChildren<Animator>(true);
            animator.runtimeAnimatorController = controller;
            var visual = new GameObject("Staging citizen visual axes").transform;
            visual.SetParent(actor.transform, false);
            animator.transform.SetParent(visual, true);
            var upright = actor.AddComponent<EncounterUpright>();
            upright.visual = visual;
            upright.animator = animator;
            actor.AddComponent<NpcGrounding>();
            actor.SetActive(true);
            foreach (var collider in actor.GetComponentsInChildren<Collider>())
                UnityEngine.Object.DestroyImmediate(collider);
            return animator;
        }

        // The landing and canopy base share y=.46801 m. The restaurant
        // set floor and building base share y=.05 m. Lift only the set visuals.
        RaiseFloorVisual(Find("SET_SUBWAY_EntryLanding"), "EX09 separated landing surface");
        RaiseFloorVisual(Find("SET_RESTAURANT_Floor"), "EX23 separated restaurant floor");

        var litter = objects.Where(obj => obj.name.StartsWith("EVS_14_CLN_TRASH_BOTTLE_01", StringComparison.Ordinal))
            .OrderBy(obj => obj.name, StringComparer.Ordinal).ToArray();
        var wait = Find("FULL_EVENT_14_INTERACT").position;
        var litterAccent = Find("EVS_04_QueueMarker").GetComponent<Renderer>().sharedMaterial;
        for (int i = 0; i < litter.Length; i++)
        {
            var bottle = litter[i];
            // Keep a cleanup pile beside the riverside path, within the follower view.
            var point = wait + new Vector3(2.6f + (i % 2) * .37f, .14f, .55f + i * .38f);
            bottle.position = point;
            bottle.Rotate(Vector3.forward, 75f + i * 17f, Space.World);
            bottle.localScale *= 2.65f;
            if (i % 2 == 0) bottle.GetComponent<Renderer>().sharedMaterial = litterAccent;
        }

        foreach (var (oldName, character) in new[] { ("V003_REVIEW_NPC_01", "npc_03"), ("V003_REVIEW_NPC_02", "npc_02") })
        {
            var old = Find(oldName);
            var shoes = old.GetComponentsInChildren<Renderer>(true).Single(renderer => renderer.name.EndsWith("_SHOES"));
            var point = shoes.bounds.center;
            point.y = shoes.bounds.min.y;
            old.gameObject.SetActive(false);
            Citizen("EX14 riverside resident " + character, character, point, point + Vector3.right, waiting);
        }

        // The grass beside the walkable network has a mesh but no physics surface.
        // Use it for placement, then remove the editor-only probe collider.
        var terrain = Find("FULL_V003_Terrain");
        var grassProbe = terrain.gameObject.AddComponent<MeshCollider>();
        grassProbe.sharedMesh = terrain.GetComponent<MeshFilter>().sharedMesh;
        try
        {
            var planting = Find("EVS_20");
            planting.position += Vector3.forward * 3.5f;
            Physics.SyncTransforms();
            var soil = Find("EVS_20_PlantingSoil").GetComponent<Renderer>().bounds.center;
            if (!grassProbe.Raycast(new Ray(soil + Vector3.up * 3f, Vector3.down), out var site, 6f))
                throw new InvalidOperationException("No grass surface beneath EX20 planting display.");
            planting.position += Vector3.up * (site.point.y + .04f - soil.y);
            soil = site.point;
            Citizen("EX20 resident by shovel", "npc_02", soil + new Vector3(-1.3f, 0, .45f), soil, interaction);
            Citizen("EX20 resident by watering can", "npc_04", soil + new Vector3(.9f, 0, .85f), soil, waiting);
        }
        finally
        {
            UnityEngine.Object.DestroyImmediate(grassProbe);
        }

        var table = Find("EVS_25_TableTop").GetComponent<Renderer>().bounds;
        var shopper = Citizen("EX25 person by merchandise", "npc_02",
            new Vector3(table.min.x - .38f, table.min.y - .7f, table.center.z - .12f), table.center, interaction);
        var item = objects.Where(obj => obj.name.StartsWith("EVS_25_StoreGoods", StringComparison.Ordinal))
            .Select(obj => obj.GetComponent<MeshRenderer>())
            .OrderBy(renderer => (renderer.bounds.center - shopper.transform.position).sqrMagnitude).First();
        GameObjectUtility.SetStaticEditorFlags(item.gameObject, 0);
        var merchandise = shopper.gameObject.AddComponent<V003StoreMerchandise>();
        merchandise.item = item;
        merchandise.shopper = shopper;
    }

    private static void RaiseFloorVisual(Transform floor, string name)
    {
        var source = floor.GetComponent<MeshRenderer>();
        var visual = new GameObject(name);
        visual.transform.SetParent(floor, false);
        visual.transform.position += Vector3.up * .025f;
        visual.AddComponent<MeshFilter>().sharedMesh = floor.GetComponent<MeshFilter>().sharedMesh;
        var renderer = visual.AddComponent<MeshRenderer>();
        renderer.sharedMaterials = source.sharedMaterials;
        renderer.shadowCastingMode = source.shadowCastingMode;
        renderer.receiveShadows = source.receiveShadows;
        source.enabled = false;
    }
}
